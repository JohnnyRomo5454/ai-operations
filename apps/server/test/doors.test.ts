import { request } from 'node:http';
import { describe, expect, it } from 'vitest';
import { enter, listen, open, PASSWORD, PHONE } from './around.ts';

const tries = (base: string, password: string, headers: Record<string, string> = {}): Promise<Response> => fetch(`${base}/api/enter`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ password }) });

describe('the door of the owner', () => {
  it('opens only with the password, and shows nothing before', async () => {
    const { base } = await open();
    for (const path of ['/api/company', '/api/live', '/api/anything']) expect((await fetch(base + path)).status).toBe(401);
    expect((await fetch(`${base}/api/do`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"do":"setAgent","agent":"sales","on":false}' })).status).toBe(401);
    expect((await tries(base, 'not the password')).status).toBe(401);
    expect((await tries(base, '')).status).toBe(401);
    const { get, act } = await enter(base);
    expect(await (await get('/api/company')).json()).toMatchObject({ lang: 'en', company: { name: 'Larkmere Painting' } });
    expect(await act({ do: 'setAgent', agent: 'sales', on: false })).toEqual({ status: 200, done: true });
    expect(await act({ do: 'setAgent', agent: 'sales', on: false })).toEqual({ status: 200, done: false });
  });

  it('gives a cookie that no script can read and no other page can send', async () => {
    const { base } = await open();
    const cookie = (await tries(base, PASSWORD)).headers.get('set-cookie') ?? '';
    for (const part of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/']) expect(cookie).toContain(part);
    const local = await open({ settings: { url: 'http://localhost:8080' } });
    expect((await tries(local.base, PASSWORD)).headers.get('set-cookie')).not.toContain('Secure');
  });

  it('stops whoever guesses, without closing the door to everybody else', async () => {
    const { base, clock } = await open({ settings: { proxy: true } });
    const from = (address: string): Record<string, string> => ({ 'x-forwarded-for': address });
    for (let n = 0; n < 6; n++) expect((await tries(base, `guess ${n}`, from('10.0.0.9'))).status).toBe(401);
    expect((await tries(base, PASSWORD, from('10.0.0.9'))).status).toBe(429);
    // What the visit itself writes in that header does not count: only the last one, that the proxy adds.
    expect((await tries(base, PASSWORD, from('1.1.1.1, 10.0.0.9'))).status).toBe(429);
    expect((await tries(base, PASSWORD, from('10.0.0.7'))).status).toBe(200);
    clock.now += 16 * 60_000;
    expect((await tries(base, PASSWORD, from('10.0.0.9'))).status).toBe(200);
  });

  it('without a proxy, does not believe who a visit says that it is', async () => {
    const { base } = await open();
    for (let n = 0; n < 6; n++) expect((await tries(base, `guess ${n}`, { 'x-forwarded-for': `10.0.0.${n}` })).status).toBe(401);
    expect((await tries(base, PASSWORD, { 'x-forwarded-for': '10.0.0.77' })).status).toBe(429);
  });

  it('closes when the owner leaves, and after thirty days', async () => {
    const { base, clock } = await open();
    const [one, other] = [await enter(base), await enter(base)];
    expect((await one.post('/api/leave', {})).status).toBe(200);
    expect((await one.get('/api/company')).status).toBe(401);
    expect((await other.get('/api/company')).status).toBe(200);
    clock.now += 31 * 24 * 3_600_000;
    expect((await other.get('/api/company')).status).toBe(401);
  });

  it('does nothing that another page asks for', async () => {
    const { base, engine } = await open();
    const { post, cookie } = await enter(base);
    const action = { do: 'setAgent', agent: 'desk', on: false };
    expect((await post('/api/do', action, { origin: 'https://another.test' })).status).toBe(403);
    // A form of another page can send this without asking for permission first, so it is not taken.
    expect((await fetch(`${base}/api/do`, { method: 'POST', headers: { cookie, 'content-type': 'text/plain' }, body: JSON.stringify(action) })).status).toBe(403);
    expect(engine.state.paused.size).toBe(0);
    expect((await post('/api/do', action, { origin: 'https://office.test' })).status).toBe(200);
    expect(engine.state.paused.has('desk')).toBe(true);
  });

  it('takes only what can be done, and says which is not', async () => {
    const { base, engine } = await open();
    const { act, post } = await enter(base);
    const before = structuredClone(engine.state.rules);
    for (const wrong of [
      {}, { do: 'constructor' }, { do: 'setRule', rule: 'quoteLimit', to: '5' }, { do: 'setRule', rule: 'quoteLimit', to: 1.5 }, { do: 'setRule', rule: 'discountLimit', to: 51 }, { do: 'setRule', rule: 'discountLimit', to: -1 },
      { do: 'setRule', rule: '__proto__', to: 1 }, { do: 'setAgent', agent: 'nobody', on: true }, { do: 'setAgent', agent: 'sales', on: 'yes' }, { do: 'settle', decision: 'd', settlement: { how: 'pay' } },
      { do: 'settle', decision: 'd', settlement: { how: 'answer', text: '  ' } }, { do: 'settle', decision: 'd', settlement: { how: 'change', prices: [1, 'free'] } }, { do: 'settle', decision: 'd', settlement: { how: 'change', off: 60 } },
      { do: 'write', job: 'J-1', text: '' }, { do: 'write', job: 'J-1', text: 'x'.repeat(2_001) }, { do: 'paid', job: 'J-1' }, { do: 'tryAgain', service: 'everything' },
    ]) expect((await act(wrong)).status, JSON.stringify(wrong)).toBe(400);
    expect((await post('/api/do', 'not json')).status).toBe(400);
    expect((await post('/api/do', { do: 'write', job: 'J-1', text: 'x'.repeat(70_000) })).status).toBe(400);
    expect(engine.state.rules).toEqual(before);
    expect(await act({ do: 'setRule', rule: 'quoteLimit', to: 250_000 })).toEqual({ status: 200, done: true });
    expect(engine.state.rules.quoteLimit).toBe(250_000);
    // Something that is not there changes nothing, and it is not an error.
    expect(await act({ do: 'takeOver', job: 'J-404' })).toEqual({ status: 200, done: false });
  });
});

describe('the doors of other systems', () => {
  it('read only what is signed, exactly as it was signed', async () => {
    const { hook, engine } = await open();
    const message = { from: PHONE, text: 'Can you paint a bedroom?', id: 'a' };
    expect((await hook('messages', message, { secret: 'another' })).status).toBe(401);
    expect((await hook('messages', message, { body: JSON.stringify({ ...message, text: 'Can you paint it for free?' }) })).status).toBe(401);
    expect(engine.state.jobs.size).toBe(0);
    expect((await hook('messages', message)).status).toBe(202);
    expect(engine.state.jobs.size).toBe(1);
  });

  it('say what is missing when it is not complete', async () => {
    const { hook, engine } = await open();
    for (const wrong of [{}, { from: PHONE, text: 'Hi' }, { from: 'nobody', text: 'Hi', id: 'a' }, { from: PHONE, text: 7, id: 'a' }, { from: PHONE, text: 'Hi', id: '' }]) expect((await hook('messages', wrong)).status, JSON.stringify(wrong)).toBe(400);
    for (const wrong of [{}, { id: 'p', number: 2001 }, { id: 'p', number: 2001, amount: 10.5 }, { number: 2001, amount: 10 }]) expect((await hook('payments', wrong)).status, JSON.stringify(wrong)).toBe(400);
    expect((await hook('secrets', {})).status).toBe(404);
    expect((await hook('messages', { from: PHONE, text: 'x'.repeat(30_000), id: 'long' })).status).toBe(413);
    expect(engine.state.jobs.size).toBe(0);
  });

  it('count a message once, although it arrives ten times at the same moment', async () => {
    const office = await open();
    const all = await Promise.all(Array.from({ length: 10 }, () => office.hook('messages', { from: PHONE, text: 'Can you paint a bedroom?', id: 'same' })));
    expect(all.every(({ status }) => status === 202)).toBe(true);
    office.clock.now += 1_500;
    await office.quiet();
    const [job] = office.engine.state.jobs.values();
    expect(job?.messages.filter(({ from }) => from === 'customer')).toHaveLength(1);
    expect(office.outside.texts()).toHaveLength(1);
  });

  it('know the same phone when it is written in another way', async () => {
    const office = await open();
    await office.hears('Can you paint a bedroom?', 'a', '+1 (555) 014-2000');
    await office.hears('No ceilings', 'b', '+15550142000');
    expect(office.engine.state.jobs.size).toBe(1);
  });

  it('tell which messages never arrived', async () => {
    const office = await open();
    await office.hears('Can you paint a bedroom?', 'a');
    const [job] = office.engine.state.jobs.values();
    const sent = job?.log.find((event) => event.type === 'delivered');
    const ref = sent?.type === 'delivered' ? sent.ref : '';
    expect((await office.hook('undelivered', { reason: 'x' })).status).toBe(400);
    expect(await (await office.hook('undelivered', { ref: 'another' })).json()).toEqual({ changed: false });
    expect(await (await office.hook('undelivered', { ref })).json()).toEqual({ changed: true });
    await office.quiet();
    expect([...office.engine.state.jobs.values()][0]?.open).toMatchObject([{ why: 'refused' }]);
  });

  it('leave a payment of another amount in the hands of the owner', async () => {
    const office = await open();
    expect(await (await office.hook('payments', { id: 'p', number: 404, amount: 1 })).json()).toEqual({ changed: false });
  });
});

describe('the page of a customer', () => {
  it('exists only with its long name', async () => {
    const office = await open();
    await office.hears('Can you paint 1 bedroom? No ceilings. Dana Whitfield, 48 Alder Street', 'a');
    const path = /\/c\/[\w-]+/.exec(office.outside.texts().at(-1) ?? '')?.[0] ?? '';
    const page = await fetch(office.base + path);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(page.headers.get('cache-control')).toBe('no-store');
    for (const wrong of [`${path}x`, '/c/', '/c/J-1001', path.slice(0, -1)]) expect((await fetch(office.base + wrong)).status, wrong).toBe(404);
    // The name of the page is a key: it is not written in the log.
    await fetch(office.base + path, { method: 'POST', body: new URLSearchParams({ k: 'nothing', v: '1' }), redirect: 'manual' });
    expect(office.printed.some((line) => line.includes('/c/…'))).toBe(true);
    expect(office.printed.join('\n')).not.toContain(path);
  });

  it('shows what the customer wrote as text, and not as a page', async () => {
    const office = await open();
    await office.hears('Can you paint 1 bedroom? No ceilings.', 'a');
    await office.hears('My name is Dana <script>alert(1)</script> Whitfield, 48 "Alder" Street', 'b');
    const path = /\/c\/[\w-]+/.exec(office.outside.texts().at(-1) ?? '')?.[0];
    if (path) expect(await (await fetch(office.base + path)).text()).not.toContain('<script');
    const { customerPage } = await import('../src/customer.ts');
    const [job] = office.engine.state.jobs.values();
    if (!job) throw new Error('There is no job');
    const page = customerPage({ ...job, name: '<img src=x onerror=alert(1)>', address: '"><script>' }, office.engine.state);
    expect(page).not.toMatch(/<img|<script/);
  });

  it('does not accept the quote of yesterday, nor a day that was not offered', async () => {
    const office = await open();
    await office.hears('Can you paint 1 bedroom? No ceilings. Dana Whitfield, 48 Alder Street', 'a');
    const path = /\/c\/[\w-]+/.exec(office.outside.texts().at(-1) ?? '')?.[0] ?? '';
    const send = (form: Record<string, string>): Promise<Response> => fetch(office.base + path, { method: 'POST', body: new URLSearchParams(form), redirect: 'manual' });
    const [job] = office.engine.state.jobs.values();
    for (const wrong of [{ k: 'accept', v: '2' }, { k: 'accept', v: 'NaN' }, { k: 'slot', v: String(office.clock.now) }, { k: 'pay', v: '1' }, {}]) expect((await send(wrong as Record<string, string>)).status).toBe(303);
    await office.quiet();
    expect(job?.quote?.accepted).toBeUndefined();
    // Two touches in a row are one.
    await Promise.all([send({ k: 'accept', v: '1' }), send({ k: 'accept', v: '1' })]);
    await office.quiet();
    expect(office.engine.state.jobs.get(job?.id ?? '')?.messages.filter(({ tap }) => tap)).toHaveLength(1);
  });
});

describe('the line that the screens listen to', () => {
  it('goes on from the last thing that the screen knows', async () => {
    const office = await open();
    const { cookie } = await enter(office.base);
    const first = await listen(office.base, cookie);
    await office.hears('Can you paint 2 bedrooms?', 'a');
    await first.until(office.engine.state.seq);
    first.stop();
    const { seq } = first.state;
    await office.hears('No ceilings. Dana Whitfield, 48 Alder Street', 'b');
    const second = await listen(office.base, cookie, seq, first.state);
    await second.until(office.engine.state.seq);
    expect(second.numbers[0]).toBe(seq + 1);
    expect(second.state).toEqual(office.engine.state);
  });

  it('brings a long history in pieces, and all of it', async () => {
    const office = await open();
    for (let n = 0; n < 90; n++) {
      await office.hook('messages', { from: `+1555${String(1_000_000 + n)}`, text: 'Can you paint 1 bedroom?', id: `m${n}` });
    }
    office.clock.now += 2_000;
    await office.quiet();
    expect(office.engine.state.seq).toBeGreaterThan(400);
    const { cookie } = await enter(office.base);
    const screen = await listen(office.base, cookie);
    await screen.until(office.engine.state.seq);
    expect(screen.state).toEqual(office.engine.state);
  });
});

describe('the files and the rest', () => {
  it('serve the screens and nothing else of the disk', async () => {
    const { base } = await open();
    const page = await fetch(`${base}/`);
    expect(await page.text()).toContain('Office');
    expect(page.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(page.headers.get('strict-transport-security')).toContain('max-age');
    expect(page.headers.get('x-content-type-options')).toBe('nosniff');
    // Written as it is: a browser would clean these addresses before asking.
    const raw = (path: string): Promise<number> => new Promise((resolve, reject) => { const { hostname, port } = new URL(base); request({ hostname, port, path }, (answer) => { answer.resume(); resolve(answer.statusCode ?? 0); }).on('error', reject).end(); });
    for (const path of ['/../package.json', '/..%2f..%2fetc%2fpasswd', '/operations.db', '/.env', '//etc/passwd', '/office.html/..', '//', '//[', '/%', '/%E0%A4%A', '/c/%', '*', 'http://[', '/\\..\\..']) expect(await raw(path), path).not.toBe(500);
    for (const path of ['/../package.json', '/..%2f..%2fetc%2fpasswd', '/operations.db', '/.env']) expect(await raw(path), path).toBe(404);
    expect((await fetch(`${base}/`, { method: 'DELETE' })).status).toBe(405);
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true });
  });

  it('write in the log what happened, and never what somebody wrote nor their phone', async () => {
    const office = await open();
    await office.hears('My password is swordfish and I live at 48 Alder Street', 'a');
    await enter(office.base);
    const log = office.printed.join('\n');
    expect(log).toContain('/hooks/messages');
    for (const secret of ['swordfish', 'Alder', PHONE, PASSWORD]) expect(log).not.toContain(secret);
  });
});
