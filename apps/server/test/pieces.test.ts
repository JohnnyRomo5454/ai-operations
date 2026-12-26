import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, onTestFinished } from 'vitest';
import { moment, ServiceError, type Event } from '@operations/engine';
import { larkmere } from '../../../companies/larkmere.ts';
import { copyToday, nextCopy } from '../src/copies.ts';
import { openDatabase, type Database } from '../src/database.ts';
import { httpMessages, isSigned, signature } from '../src/messages.ts';
import { calendar, invoices } from '../src/office.ts';
import { Sessions } from '../src/sessions.ts';
import { readSettings } from '../src/settings.ts';
import { sqliteStore } from '../src/store.ts';
import { folder, open, PASSWORD, SECRET, TUESDAY } from './around.ts';

const database = (at = folder()): Database => {
  const db = openDatabase(join(at, 'operations.db'));
  onTestFinished(() => { try { db.close(); } catch { /* it was already closed */ } });
  return db;
};
const event = (seq: number, change: Partial<Event> = {}): Event => ({ seq, at: TUESDAY, job: null, by: 'owner', type: 'agent', agent: 'sales', on: true, ...change }) as Event;
const zone = larkmere.timeZone;

describe('the database', () => {
  it('saves all the events of a change, or none', async () => {
    const store = sqliteStore(database());
    await store.append([event(1), event(2)]);
    // The second one has a number that is taken: neither of them stays.
    await expect(store.append([event(3), event(2)])).rejects.toThrow();
    expect((await store.load()).map(({ seq }) => seq)).toEqual([1, 2]);
    await store.append([event(3)]);
    expect(await store.load()).toEqual([event(1), event(2), event(3)]);
  });

  it('does not let anyone change or delete what is written', async () => {
    const db = database();
    await sqliteStore(db).append([event(1)]);
    expect(() => db.exec("UPDATE events SET body = '{}'")).toThrow(/does not change/);
    expect(() => db.exec('DELETE FROM events')).toThrow(/not deleted/);
  });

  it('does not touch a database of a newer version', () => {
    const at = folder();
    const db = openDatabase(join(at, 'operations.db'));
    db.exec('PRAGMA user_version = 99');
    db.close();
    expect(() => openDatabase(join(at, 'operations.db'))).toThrow(/newer version/);
  });

  it('does not open something else', () => {
    const at = folder();
    writeFileSync(join(at, 'operations.db'), 'This is not a database, and it is long enough to be sure of it.'.repeat(20));
    expect(() => openDatabase(join(at, 'operations.db'))).toThrow();
  });
});

describe('the copies', () => {
  it('are whole, can be opened, and only the last fourteen stay', async () => {
    const at = folder();
    const db = database(at);
    await sqliteStore(db).append([event(1), event(2)]);
    for (let day = 1; day <= 20; day++) copyToday(db, at, moment(zone, 2027, 1, day, 3), zone);
    const names = readdirSync(join(at, 'copies')).sort();
    expect(names).toHaveLength(14);
    expect(names.at(-1)).toBe('operations-2027-01-20.db');
    const copy = new DatabaseSync(join(at, 'copies', names.at(-1) ?? ''), { readOnly: true });
    expect(copy.prepare('SELECT count(*) AS n FROM events').get()).toEqual({ n: 2 });
    copy.close();
    // The copy of today can be made again.
    expect(existsSync(copyToday(db, at, moment(zone, 2027, 1, 20, 9), zone))).toBe(true);
  });

  it('are made at three in the morning, while the server works', async () => {
    expect(nextCopy(moment(zone, 2027, 1, 5, 2), zone)).toBe(moment(zone, 2027, 1, 5, 3));
    expect(nextCopy(moment(zone, 2027, 1, 5, 3), zone)).toBe(moment(zone, 2027, 1, 6, 3));
    const office = await open();
    await office.hears('Can you paint a bedroom?', 'a');
    await office.until(moment(zone, 2027, 1, 6, 4));
    expect(readdirSync(join(office.data, 'copies'))).toEqual(['operations-2027-01-06.db']);
  });
});

describe('the calendar and the invoices of the company', () => {
  const book = (key: string, start: number, end: number): Parameters<ReturnType<typeof calendar>['book']>[0] => ({ key, slot: { start, end }, title: 'Dana', address: '48 Alder Street' });
  const [start, end] = [moment(zone, 2027, 1, 7, 8), moment(zone, 2027, 1, 7, 17)];

  it('give each crew one job at a time, and the same answer to the same name', async () => {
    const dates = calendar(database(), larkmere);
    const first = await dates.book(book('a', start, end));
    expect(await dates.book(book('a', start, end))).toEqual({ ...first, repeated: true });
    expect(await dates.book(book('b', start, end))).toHaveProperty('ref');
    // The company has two crews.
    expect(await dates.book(book('c', start, end))).toEqual({ taken: true });
    if (!('ref' in first)) throw new Error('It was not booked');
    await dates.cancel({ key: 'x', ref: first.ref } as Parameters<typeof dates.cancel>[0]);
    await dates.cancel({ key: 'x', ref: first.ref } as Parameters<typeof dates.cancel>[0]);
    const again = await dates.book(book('c', start, end));
    expect(again).toHaveProperty('ref');
    expect('ref' in again && again.ref).not.toBe(first.ref);
  });

  it('never make two invoices for one job', async () => {
    const bills = invoices(database(), () => TUESDAY);
    const one = { key: 'J-1/invoice', number: 2_001, total: 168_000 } as Parameters<typeof bills.invoice>[0];
    expect(await bills.invoice(one)).toEqual({ ref: 'INV-2001' });
    expect(await bills.invoice(one)).toEqual({ ref: 'INV-2001', repeated: true });
  });
});

describe('the sessions', () => {
  it('are kept without the secret: a copy of the database does not open the door', () => {
    const db = database();
    const door = new Sessions({ db, password: PASSWORD, now: () => TUESDAY });
    const result = door.enter(PASSWORD, 'here');
    if (!('secret' in result)) throw new Error('It did not open');
    const kept = JSON.stringify(db.prepare('SELECT * FROM sessions').all());
    expect(kept).not.toContain(result.secret);
    expect(kept).not.toContain(PASSWORD);
    const [{ hash } = { hash: '' }] = db.prepare('SELECT hash FROM sessions').all() as { hash: string }[];
    expect(door.has(hash)).toBe(false);
    expect(door.has(result.secret)).toBe(true);
    for (const wrong of [undefined, '', 'x', `${result.secret}x`]) expect(door.has(wrong)).toBe(false);
    // After closing and opening the server, whoever was in is still in.
    expect(new Sessions({ db, password: PASSWORD, now: () => TUESDAY + 1 }).has(result.secret)).toBe(true);
  });
});

describe('the messages that leave', () => {
  const message = { key: 'J-1/m1', to: '+15550142', text: 'Hi', lang: 'en', job: { id: 'J-1' }, message: {} } as unknown as Parameters<ReturnType<typeof httpMessages>['send']>[0];
  const send = (answer: () => Response | Promise<Response>): Promise<unknown> => httpMessages({ url: 'https://gateway.test', secret: SECRET, fetch: async () => answer(), link: () => 'https://office.test/c/x' }).send(message);
  const kind = async (work: Promise<unknown>): Promise<unknown> => work.then((answer) => answer, (problem: unknown) => (problem instanceof ServiceError ? problem.kind : problem));

  it('know when to insist, when to give up and when it was already sent', async () => {
    expect(await send(() => Response.json({ ref: 'sms-1' }))).toEqual({ ref: 'sms-1', repeated: false });
    expect(await send(() => Response.json({ ref: 'sms-1', repeated: true }))).toEqual({ ref: 'sms-1', repeated: true });
    expect(await send(() => new Response('', { status: 409 }))).toEqual({ ref: 'J-1/m1', repeated: true });
    expect(await send(() => new Response('OK'))).toEqual({ ref: 'J-1/m1', repeated: false });
    for (const status of [408, 425, 429, 500, 503]) expect(await kind(send(() => new Response('', { status }))), String(status)).toBe('down');
    for (const status of [400, 401, 404, 422]) expect(await kind(send(() => new Response('', { status }))), String(status)).toBe('refused');
    expect(await kind(send(() => { throw new TypeError('fetch failed'); }))).toBe('down');
  });

  it('carry a signature that changes with each letter', () => {
    const body = '{"a":1}';
    expect(isSigned(SECRET, body, signature(SECRET, body))).toBe(true);
    // The same value as `openssl dgst -sha256 -hmac key`: another program can make it.
    expect(signature('key', 'The quick brown fox jumps over the lazy dog')).toBe('sha256=f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
    for (const wrong of [undefined, '', 'sha256=', signature(SECRET, `${body} `), signature('another', body), [signature(SECRET, body)]]) expect(isSigned(SECRET, body, wrong)).toBe(false);
  });
});

describe('the settings', () => {
  const right = { OWNER_PASSWORD: PASSWORD, HOOK_SECRET: SECRET };
  it('work with only two, and everything else is optional', () => {
    expect(readSettings(right)).toMatchObject({ port: 8080, url: 'http://localhost:8080', lang: 'en', proxy: false });
    expect(readSettings(right)).not.toHaveProperty('ai');
    expect(readSettings(right)).toMatchObject({ folder: join(import.meta.dirname, '../../../.data'), screens: join(import.meta.dirname, '../../web/dist-office') });
    expect(readSettings({ ...right, DATA_FOLDER: '/srv/data' })).toMatchObject({ folder: '/srv/data' });
    expect(readSettings({ ...right, PUBLIC_URL: 'https://office.example.test', TELEGRAM_TOKEN: '123456:abcdefghijklmnopqrstuvwx', TELEGRAM_CHAT: '-7001', ANTHROPIC_API_KEY: 'k', AI_DOLLARS_PER_DAY: '2.5', OWNER_LANGUAGE: 'es', BEHIND_PROXY: 'yes' })).toMatchObject({ lang: 'es', proxy: true, telegram: { chat: '-7001' }, ai: { model: 'claude-haiku-5-5', dollarsPerDay: 2.5 } });
  });

  it('say what is wrong with each one, without repeating a secret', () => {
    const cases: [string, Record<string, string>][] = [
      ['OWNER_PASSWORD', { OWNER_PASSWORD: 'elevenchars' }], ['HOOK_SECRET', { HOOK_SECRET: 'tiny' }], ['PORT', { PORT: '99999' }], ['PORT', { PORT: 'http' }], ['PUBLIC_URL', { PUBLIC_URL: 'http://office.example.test' }], ['PUBLIC_URL', { PUBLIC_URL: 'https://office.example.test/' }],
      ['OWNER_LANGUAGE', { OWNER_LANGUAGE: 'fr' }], ['MESSAGES_URL', { MESSAGES_URL: 'http://gateway.test' }], ['TELEGRAM_TOKEN', { TELEGRAM_TOKEN: '123456:abcdefghijklmnopqrstuvwx' }], ['TELEGRAM_CHAT', { TELEGRAM_TOKEN: '123456:abcdefghijklmnopqrstuvwx', TELEGRAM_CHAT: 'me' }], ['TELEGRAM_TOKEN', { TELEGRAM_TOKEN: 'mine', TELEGRAM_CHAT: '7' }], ['AI_MODEL', { ANTHROPIC_API_KEY: 'k', AI_MODEL: 'toString' }], ['TWILIO_ACCOUNT', { TWILIO_ACCOUNT: `AC${'0'.repeat(32)}` }], ['TWILIO_FROM', { TWILIO_ACCOUNT: `AC${'0'.repeat(32)}`, TWILIO_TOKEN: 't', TWILIO_FROM: 'me' }], ['MESSAGES_URL', { MESSAGES_URL: 'https://gateway.test', TWILIO_ACCOUNT: `AC${'0'.repeat(32)}`, TWILIO_TOKEN: 't', TWILIO_FROM: '+15550100' }], ['AI_DOLLARS_PER_DAY', { AI_DOLLARS_PER_DAY: 'all' }],
    ];
    for (const [name, change] of cases) {
      const result = readSettings({ ...right, ...change });
      expect('missing' in result && result.missing.some((line) => line.startsWith(name)), `${name} ${JSON.stringify(change)}`).toBe(true);
      expect(JSON.stringify(result)).not.toContain(PASSWORD);
    }
  });

  it('are all explained in the example file, and the example names nothing that does not exist', () => {
    const example = readFileSync(join(import.meta.dirname, '../../../.env.example'), 'utf8');
    const source = readFileSync(join(import.meta.dirname, '../src/settings.ts'), 'utf8');
    const read = [...new Set([...source.matchAll(/get\('([A-Z_]+)'\)/g)].map(([, name]) => name))].sort();
    const told = [...new Set([...example.matchAll(/^#? ?([A-Z_]{4,})=/gm)].map(([, name]) => name))].sort();
    expect(told).toEqual(read);
  });
});
