import { createHmac } from 'node:crypto';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { ServiceError, type Services } from '@operations/engine';
import { openDatabase } from '../src/database.ts';
import { isFromTwilio, messageFrom, twilioMessages } from '../src/twilio.ts';
import { folder, open, Outside, type Opened } from './around.ts';

const ACCOUNT = { account: `AC${'0'.repeat(32)}`, token: 'a-false-token', from: '+15550100' };
type Kept = { sid: string; to: string; from: string; body: string; status: string; direction: string; date_created: string; date_sent: string | null };

/** Twilio, false: it answers with the fields of its documentation, and remembers what it sent. */
class Twilio {
  messages: Kept[] = [];
  calls: { method: string; url: string; body: URLSearchParams; authorization: string | null }[] = [];
  /** What to do instead of answering well. */
  instead: ((method: string) => Response | null) | null = null;
  fetch = (async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body instanceof URLSearchParams ? init.body : new URLSearchParams();
    this.calls.push({ method, url: input, body, authorization: new Headers(init.headers).get('authorization') });
    if (method === 'GET') {
      const answer = this.instead?.('GET');
      if (answer) return answer;
      const to = new URL(input).searchParams.get('To');
      return Response.json({ messages: this.messages.filter((one) => one.to === to), next_page_uri: null });
    }
    const early = this.instead?.('before');
    if (early) return early;
    const kept: Kept = { sid: `SM${String(this.messages.length + 1).padStart(32, '0')}`, to: body.get('To') ?? '', from: body.get('From') ?? '', body: body.get('Body') ?? '', status: 'queued', direction: 'outbound-api', date_created: new Date().toUTCString(), date_sent: null };
    this.messages.push(kept);
    const late = this.instead?.('after');
    return late ?? Response.json(kept, { status: 201 });
  }) as typeof globalThis.fetch;
}

function service(from = ACCOUNT.from): { twilio: Twilio; send: (key: string, text?: string, to?: string) => ReturnType<Services['messages']['send']> } {
  const twilio = new Twilio();
  const db = openDatabase(join(folder(), 'operations.db'));
  onTestFinished(() => db.close());
  const messages = twilioMessages({ ...ACCOUNT, from, db, fetch: twilio.fetch, link: () => 'https://office.test/c/x' });
  return { twilio, send: (key, text = 'Hi Dana', to = '+15550142') => messages.send({ key, to, text, lang: 'en', job: { id: 'J-1' }, message: {} } as unknown as Parameters<Services['messages']['send']>[0]) };
}
const kind = (work: Promise<unknown>): Promise<unknown> => work.then((answer) => answer, (problem: unknown) => (problem instanceof ServiceError ? problem.kind : problem));

describe('sending with Twilio', () => {
  it('sends each message once, with the account and the number of the company', async () => {
    const { twilio, send } = service();
    const first = await send('a');
    expect(first).toEqual({ ref: `SM${'1'.padStart(32, '0')}` });
    expect(await send('a')).toEqual({ ...first, repeated: true });
    expect(twilio.calls).toHaveLength(1);
    expect(twilio.calls[0]).toMatchObject({ method: 'POST', url: `https://api.twilio.com/2010-04-01/Accounts/${ACCOUNT.account}/Messages.json`, authorization: `Basic ${Buffer.from(`${ACCOUNT.account}:${ACCOUNT.token}`).toString('base64')}` });
    expect(Object.fromEntries(twilio.calls[0]?.body ?? [])).toEqual({ To: '+15550142', From: '+15550100', Body: 'Hi Dana' });
  });

  it('when the answer does not arrive, asks what was sent before sending again', async () => {
    const { twilio, send } = service();
    // It was sent, and the line was cut before the answer.
    twilio.instead = (when) => { if (when === 'after') throw new TypeError('fetch failed'); return null; };
    expect(await kind(send('a'))).toBe('down');
    twilio.instead = null;
    expect(await send('a')).toMatchObject({ repeated: true });
    expect(twilio.messages).toHaveLength(1);

    // It was not sent: the line was cut before arriving.
    twilio.instead = (when) => { if (when === 'before') throw new TypeError('fetch failed'); return null; };
    expect(await kind(send('b', 'Another one'))).toBe('down');
    twilio.instead = null;
    expect(await send('b', 'Another one')).not.toHaveProperty('repeated');
    expect(twilio.messages.map(({ body }) => body)).toEqual(['Hi Dana', 'Another one']);
  });

  it('does not take for sent one that failed, one of another day or one of somebody else', async () => {
    const { twilio, send } = service();
    const kept = (change: Partial<Kept>): Kept => ({ sid: 'SMold', to: '+15550142', from: '+15550100', body: 'Hi Dana', status: 'delivered', direction: 'outbound-api', date_created: new Date().toUTCString(), date_sent: null, ...change });
    twilio.messages = [kept({ status: 'failed' }), kept({ date_created: 'Mon, 04 Jan 2021 10:00:00 +0000' }), kept({ to: '+15550199' }), kept({ direction: 'inbound' }), kept({ body: 'Hi Leo' })];
    twilio.instead = (when) => { if (when === 'before') throw new TypeError('fetch failed'); return null; };
    await kind(send('a'));
    twilio.instead = null;
    expect(await send('a')).not.toHaveProperty('repeated');
    expect(twilio.messages).toHaveLength(6);
  });

  it('knows when to insist and when a person has to look', async () => {
    const { twilio, send } = service();
    for (const status of [401, 403, 429, 500, 503]) {
      twilio.instead = (when) => (when === 'before' ? Response.json({ code: 20003, message: 'No', status }, { status }) : null);
      expect(await kind(send(`x${status}`)), String(status)).toBe('down');
    }
    twilio.instead = (when) => (when === 'before' ? Response.json({ code: 21610, message: 'Attempt to send to unsubscribed recipient', status: 400 }, { status: 400 }) : null);
    expect(await kind(send('stop'))).toBe('refused');
    // Not even the list answers: then nothing is sent, because nobody knows.
    twilio.instead = (when) => (when === 'GET' ? Response.json({}, { status: 500 }) : null);
    expect(await kind(send('stop'))).toBe('down');
    expect(twilio.messages).toEqual([]);
  });

  it('writes to WhatsApp from WhatsApp, and lets a messaging service choose its number', async () => {
    const one = service();
    await one.send('a', 'Hi', 'whatsapp:+15550142');
    expect(one.twilio.calls[0]?.body.get('From')).toBe('whatsapp:+15550100');
    const other = service(`MG${'a'.repeat(32)}`);
    await other.send('a', 'Hi', 'whatsapp:+15550142');
    expect(Object.fromEntries(other.twilio.calls[0]?.body ?? [])).toEqual({ To: 'whatsapp:+15550142', MessagingServiceSid: `MG${'a'.repeat(32)}`, Body: 'Hi' });
  });
});

describe('what arrives from Twilio', () => {
  it('is signed as in the example that its own libraries use', () => {
    const form = new URLSearchParams({ To: '+18005551212', CallSid: 'CA1234567890ABCDE', Caller: '+14158675309', Digits: '1234', From: '+14158675309' });
    const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';
    expect(isFromTwilio({ token: '12345', url, form, given: 'RSOYDt4T1cUTdK1PDd93/VVr8B8=' })).toBe(true);
    for (const given of [undefined, '', 'RSOYDt4T1cUTdK1PDd93/VVr8B9=', 'x'.repeat(28)]) expect(isFromTwilio({ token: '12345', url, form, given })).toBe(false);
    expect(isFromTwilio({ token: '12345', url: `${url}3`, form, given: 'RSOYDt4T1cUTdK1PDd93/VVr8B8=' })).toBe(false);
  });

  it('is read with care', () => {
    const read = (form: Record<string, string>): unknown => messageFrom(new URLSearchParams(form));
    expect(read({ From: '+15550142', MessageSid: 'SM1', Body: ' Hi ' })).toEqual({ from: '+15550142', text: 'Hi', external: 'SM1' });
    expect(read({ From: 'whatsapp:+15550142', MessageSid: 'SM1', Body: '', NumMedia: '1' })).toEqual({ from: 'whatsapp:+15550142', text: '[photo]', external: 'SM1' });
    for (const wrong of [{ From: 'messenger:123', MessageSid: 'SM1' }, { From: '+15550142' }, { MessageSid: 'SM1' }, {}]) expect(read(wrong as Record<string, string>)).toBeNull();
  });
});

describe('the whole server with Twilio', () => {
  /** Twilio calls the server, with its signature. */
  const calls = (office: Opened, form: Record<string, string>, token = ACCOUNT.token): Promise<Response> => {
    const signature = createHmac('sha1', token).update(`https://office.test/hooks/twilio${Object.entries(form).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, value]) => name + value).join('')}`).digest('base64');
    return fetch(`${office.base}/hooks/twilio`, { method: 'POST', headers: { 'x-twilio-signature': signature }, body: new URLSearchParams(form) });
  };

  it('answers a customer who writes by WhatsApp, in their language', async () => {
    const twilio = new Twilio();
    const outside = new Outside();
    const other = outside.fetch;
    outside.fetch = async (input, init) => (String(input).startsWith('https://api.twilio.com/') ? twilio.fetch(input as string, init) : other(input, init));
    const office = await open({ settings: { messages: undefined, twilio: ACCOUNT }, outside });
    const form = { From: 'whatsapp:+15550142', To: 'whatsapp:+15550100', Body: '¿Pueden pintar 2 cuartos? Sin techos. Dana Ruiz, 48 Alder Street', MessageSid: 'SM-in-1', NumMedia: '0' };
    expect((await calls(office, form, 'another token')).status).toBe(401);
    expect(office.engine.state.jobs.size).toBe(0);
    const answer = await calls(office, form);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toContain('text/xml');
    expect(await answer.text()).toContain('<Response></Response>');
    // Twilio is not sure that it arrived, and says it again.
    await calls(office, form);
    office.clock.now += 1_500;
    await office.quiet();
    expect(twilio.messages).toHaveLength(1);
    expect(twilio.messages[0]).toMatchObject({ to: 'whatsapp:+15550142', from: 'whatsapp:+15550100' });
    expect(twilio.messages[0]?.body).toMatch(/cotización.*\$840\.00.*\nhttps:\/\/office\.test\/c\//s);
  });

  it('hears from Twilio which messages never arrived, and tells the owner', async () => {
    const twilio = new Twilio();
    const outside = new Outside();
    const other = outside.fetch;
    outside.fetch = async (input, init) => (String(input).startsWith('https://api.twilio.com/') ? twilio.fetch(input as string, init) : other(input, init));
    const office = await open({ settings: { messages: undefined, twilio: ACCOUNT }, outside });
    await calls(office, { From: '+15550142', Body: 'Can you paint 2 bedrooms?', MessageSid: 'SM-in-1', NumMedia: '0' });
    office.clock.now += 1_500;
    await office.quiet();
    const sent = twilio.messages[0]?.sid ?? '';
    expect(twilio.calls[0]?.body.get('StatusCallback')).toBe('https://office.test/hooks/twilio');
    const status = (MessageStatus: string, more: Record<string, string> = {}): Promise<Response> => calls(office, { MessageSid: sent, SmsSid: sent, MessageStatus, From: '+15550100', To: '+15550142', ...more });
    for (const good of ['queued', 'sent', 'delivered', 'read']) await status(good);
    const job = () => [...office.engine.state.jobs.values()][0];
    expect(office.engine.state.jobs.size).toBe(1);
    expect(job()?.open).toEqual([]);
    await status('undelivered', { ErrorCode: '30003' });
    await status('undelivered', { ErrorCode: '30003' });
    await office.quiet();
    expect(job()?.open).toMatchObject([{ kind: 'person', why: 'refused' }]);
    expect(job()?.log.filter(({ type }) => type === 'refused')).toMatchObject([{ reason: 'Twilio: undelivered (30003)' }]);
    expect(outside.alerts().at(-1)?.text).toContain('could not be reached');
  });

  it('without Twilio, its door does not exist', async () => {
    const office = await open();
    expect((await calls(office, { From: '+15550142', MessageSid: 'SM1', Body: 'Hi' })).status).toBe(401);
    expect(office.engine.state.jobs.size).toBe(0);
  });
});
