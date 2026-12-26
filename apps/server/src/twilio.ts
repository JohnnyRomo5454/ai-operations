import { createHmac, timingSafeEqual } from 'node:crypto';
import { ServiceError, type Services } from '@operations/engine';
import type { Database } from './database.ts';
import { withLink } from './messages.ts';

/*
 * Text messages and WhatsApp with Twilio. Checked in its documentation on 25 December 2026 (docs/connect.md has the links), and
 * never used with a real account.
 */

export type TwilioAccount = {
  /** It begins with AC. */
  account: string;
  token: string;
  /** The number that sends, or a messaging service, that begins with MG. */
  from: string;
};

const digest = (token: string, url: string, form: URLSearchParams): string =>
  createHmac('sha1', token).update(url + [...form].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([name, value]) => name + value).join('')).digest('base64');

/** Only Twilio and this server know the token, so only Twilio can sign this. The address is the public one, as it is written in its console. */
export function isFromTwilio({ token, url, form, given }: { token: string; url: string; form: URLSearchParams; given: unknown }): boolean {
  if (typeof given !== 'string') return false;
  const [right, seen] = [Buffer.from(digest(token, url, form)), Buffer.from(given)];
  return right.length === seen.length && timingSafeEqual(right, seen);
}

/** What a customer wrote. A photo arrives without words, and nobody here can see it. */
export function messageFrom(form: URLSearchParams): { from: string; text: string; external: string } | null {
  const [from, external] = [form.get('From') ?? '', form.get('MessageSid') ?? ''];
  if (!/^(?:whatsapp:)?\+\d{5,20}$/.test(from) || !external) return null;
  const text = form.get('Body')?.trim() ?? '';
  return { from, text: text || (Number(form.get('NumMedia')) > 0 ? '[photo]' : ''), external };
}

/** What happened to a message that was sent. Only what never arrived is news. */
export function lostFrom(form: URLSearchParams): { ref: string; reason: string } | null {
  const [ref, status, code] = [form.get('MessageSid'), form.get('MessageStatus') ?? '', form.get('ErrorCode')];
  return ref && ['undelivered', 'failed'].includes(status) ? { ref, reason: `Twilio: ${status}${code ? ` (${code})` : ''}` } : null;
}

/** `tell` is the address where Twilio says later what happened to each one. It has to be on the internet. */
export function twilioMessages({ account, token, from, db, fetch, link, tell }: TwilioAccount & { db: Database; fetch: typeof globalThis.fetch; link: (job: string) => string; tell?: string }): Services['messages'] {
  const known = db.prepare("SELECT ref, at FROM done WHERE service = 'messages' AND key = ?");
  const begin = db.prepare("INSERT INTO done (service, key, ref, at) VALUES ('messages', ?, '', ?) ON CONFLICT DO NOTHING");
  const end = db.prepare("UPDATE done SET ref = ? WHERE service = 'messages' AND key = ?");
  const address = `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`;
  const headers = { authorization: `Basic ${Buffer.from(`${account}:${token}`).toString('base64')}` };

  async function call(url: string, body?: URLSearchParams): Promise<Record<string, unknown>> {
    let response: Response;
    let answer: unknown;
    try {
      response = await fetch(url, { method: body ? 'POST' : 'GET', headers, ...(body ? { body } : {}), signal: AbortSignal.timeout(15_000) });
      answer = await response.json().catch(() => null);
    } catch {
      throw new ServiceError('down', 'Twilio did not answer');
    }
    // A token that is not accepted is a problem of the account, and not of this message.
    if (response.status >= 500 || [401, 403, 408, 429].includes(response.status)) throw new ServiceError('down', `Twilio answered ${response.status}`);
    const code = typeof answer === 'object' && answer !== null && 'code' in answer ? ` (${String(answer.code)})` : '';
    if (!response.ok) throw new ServiceError('refused', `Twilio said no: ${response.status}${code}`);
    if (typeof answer !== 'object' || answer === null) throw new ServiceError('down', 'The answer of Twilio could not be read');
    return answer as Record<string, unknown>;
  }

  /** Twilio has no key to recognize a repeated message. So when an attempt was cut in the middle, it is asked what it sent. */
  async function sentBefore(to: string, body: string, since: number): Promise<string | null> {
    const { messages } = await call(`${address}?${new URLSearchParams({ To: to, PageSize: '50' }).toString()}`);
    if (!Array.isArray(messages)) throw new ServiceError('down', 'The list of Twilio could not be read');
    const same = (text: unknown): boolean => String(text).replace(/\s+/g, ' ').trim() === body.replace(/\s+/g, ' ').trim();
    const found = (messages as Record<string, unknown>[]).find((one) => same(one['body']) && String(one['direction']).startsWith('outbound') && !['failed', 'canceled'].includes(String(one['status'])) && Date.parse(String(one['date_created'])) >= since - 60_000);
    return typeof found?.['sid'] === 'string' ? found['sid'] : null;
  }

  return {
    async send({ key, to, text, job, message }) {
      const body = withLink(text, job, message.card !== undefined, link);
      const before = known.get(key) as { ref: string; at: number } | undefined;
      if (before?.ref) return { ref: before.ref, repeated: true };
      if (before) {
        const ref = await sentBefore(to, body, before.at);
        if (ref) {
          end.run(ref, key);
          return { ref, repeated: true };
        }
      } else begin.run(key, Date.now());
      const sender: Record<string, string> = from.startsWith('MG') ? { MessagingServiceSid: from } : { From: to.startsWith('whatsapp:') ? `whatsapp:${from}` : from };
      const { sid } = await call(address, new URLSearchParams({ To: to, ...sender, Body: body.slice(0, 1_600), ...(tell ? { StatusCallback: tell } : {}) }));
      const ref = typeof sid === 'string' ? sid : key;
      end.run(ref, key);
      return { ref };
    },
  };
}
