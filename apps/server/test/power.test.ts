import { spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, onTestFinished } from 'vitest';
import { apply, emptyState, type Event, type State } from '@operations/engine';
import { larkmere } from '../../../companies/larkmere.ts';
import { signature } from '../src/messages.ts';
import { folder, PASSWORD, SECRET } from './around.ts';

const MAIN = join(import.meta.dirname, '../src/main.ts');
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A company of messages with a memory: it sends each key once, and remembers all the times that it was asked. */
async function gateway(): Promise<{ url: string; asked: string[]; phones: Map<string, string[]>; hang: { next: ((key: string) => void) | null } }> {
  const asked: string[] = [];
  const phones = new Map<string, string[]>();
  const sent = new Set<string>();
  const hang: { next: ((key: string) => void) | null } = { next: null };
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += String(chunk)));
    request.on('end', () => {
      const { key, to, text: words } = JSON.parse(text) as { key: string; to: string; text: string };
      asked.push(key);
      const repeated = sent.has(key);
      if (!repeated) { sent.add(key); phones.set(to, [...(phones.get(to) ?? []), words]); }
      if (hang.next) { const cut = hang.next; hang.next = null; cut(key); return; }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ref: `sms-${key}`, repeated }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/messages`, asked, phones, hang };
}

/** A port that is free now. */
async function port(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port: found } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return found;
}

/** The real program, in its own process, that can be cut off as the power does. */
async function machine(messages: string): Promise<{ base: string; data: string; on: () => Promise<void>; cut: () => Promise<void>; leave: () => Promise<number | null>; hears: (from: string, text: string, id: string) => Promise<void> }> {
  const [data, screens, at] = [folder(), folder(), await port()];
  writeFileSync(join(screens, 'office.html'), '<!doctype html><title>Office</title>');
  const base = `http://127.0.0.1:${at}`;
  let child: ChildProcess | undefined;
  const gone = (): Promise<number | null> => new Promise((resolve) => { if (!child || child.exitCode !== null || child.signalCode !== null) resolve(child?.exitCode ?? null); else child.once('exit', (code) => resolve(code)); });
  onTestFinished(() => { child?.kill('SIGKILL'); });
  const on = async (): Promise<void> => {
    child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', MAIN], { env: { PATH: process.env['PATH'], PORT: String(at), DATA_FOLDER: data, SCREENS_FOLDER: screens, OWNER_PASSWORD: PASSWORD, HOOK_SECRET: SECRET, MESSAGES_URL: messages }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    child.stderr?.on('data', (chunk) => (said += String(chunk)));
    for (let tries = 0; tries < 400; tries++) {
      if (child.exitCode !== null) throw new Error(`It did not start: ${said}`);
      if (await fetch(`${base}/health`).then(({ ok }) => ok, () => false)) return;
      await pause(25);
    }
    throw new Error(`It did not answer: ${said}`);
  };
  return {
    base, data, on,
    async cut() { child?.kill('SIGKILL'); await gone(); },
    async leave() { child?.kill('SIGTERM'); return gone(); },
    /** As a company of messages does: it insists with the same name until somebody says that it arrived. */
    async hears(from, text, id) {
      const body = JSON.stringify({ from, text, id });
      for (let tries = 0; tries < 400; tries++) {
        if (await fetch(`${base}/hooks/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': signature(SECRET, body) }, body }).then(({ ok }) => ok, () => false)) return;
        await pause(25);
      }
      throw new Error('Nobody took the message');
    },
  };
}

function read(data: string): { events: Event[]; state: State } {
  const db = new DatabaseSync(join(data, 'operations.db'), { readOnly: true });
  const events = (db.prepare('SELECT body FROM events ORDER BY seq').all() as { body: string }[]).map(({ body }) => JSON.parse(body) as Event);
  db.close();
  const state = emptyState(larkmere);
  for (const event of events) apply(state, event);
  return { events, state };
}
const until = async (true_: () => boolean, seconds = 25): Promise<void> => { for (let tries = 0; tries < seconds * 20; tries++) { if (true_()) return; await pause(50); } throw new Error('It never happened'); };

describe('a power cut in the real program', () => {
  it('in the middle of sending: the customer gets the message once', async () => {
    const phone = await gateway();
    const server = await machine(phone.url);
    await server.on();
    const cut = new Promise<string>((resolve) => { phone.hang.next = (key) => void server.cut().then(() => resolve(key)); });
    await server.hears('+15550142', 'Can you paint 2 bedrooms?', 'a');
    // The message is already in the phone of the customer, and the server was cut off before it knew.
    const key = await cut;
    expect(phone.phones.get('+15550142')).toHaveLength(1);
    expect(read(server.data).events.some(({ type }) => type === 'delivered')).toBe(false);

    await server.on();
    await until(() => phone.asked.length === 2);
    expect(phone.asked).toEqual([key, key]);
    expect(phone.phones.get('+15550142')).toHaveLength(1);
    await server.hears('+15550142', 'No ceilings. Dana Whitfield, 48 Alder Street', 'b');
    await until(() => phone.phones.get('+15550142')?.length === 2);
    expect(await server.leave()).toBe(0);
    const { events, state } = read(server.data);
    expect(events.find((event) => event.type === 'delivered')).toMatchObject({ repeated: true });
    expect([...state.jobs.values()][0]?.quote?.total).toBe(84_000);
  });

  it('seven times, while twelve customers write: nothing is lost and nothing is done twice', async () => {
    const phone = await gateway();
    const server = await machine(phone.url);
    await server.on();
    const customers = Array.from({ length: 12 }, (_one, n) => ({ from: `+1555${1_000 + n}`, rooms: (n % 2) + 1 }));
    let finished = false;
    const cuts = (async () => {
      let [count, seed] = [0, 20_270_105];
      while (count < 7 && !finished) {
        seed = (seed * 48_271) % 2_147_483_647;
        await pause(120 + (seed % 700));
        await server.cut();
        await server.on();
        count += 1;
      }
      return count;
    })();
    await Promise.all(customers.map(async ({ from, rooms }, n) => {
      await pause(n * 190);
      await server.hears(from, `Can you paint ${rooms} ${rooms === 1 ? 'bedroom' : 'bedrooms'}?`, `${from}-1`);
      await until(() => (phone.phones.get(from)?.length ?? 0) >= 1, 40);
      await server.hears(from, 'No ceilings. Dana Whitfield, 48 Alder Street', `${from}-2`);
      // The company of messages is not sure, and says it again.
      await server.hears(from, 'No ceilings. Dana Whitfield, 48 Alder Street', `${from}-2`);
    }));
    expect(await cuts).toBe(7);
    await until(() => customers.every(({ from }) => phone.phones.get(from)?.length === 2), 40);
    finished = true;
    await pause(300);
    expect(await server.leave()).toBe(0);

    const { events, state } = read(server.data);
    expect(events.map(({ seq }) => seq)).toEqual(events.map((_one, n) => n + 1));
    expect(state.jobs.size).toBe(12);
    for (const { from, rooms } of customers) {
      const job = [...state.jobs.values()].find(({ phone: number }) => number === from);
      expect(job?.quote?.total).toBe(rooms * 42_000);
      expect(job?.messages.filter((message) => message.from === 'customer')).toHaveLength(2);
      expect(phone.phones.get(from)).toHaveLength(2);
      expect(phone.phones.get(from)?.[1]).toContain('/c/');
    }
  });

  it('does not start with half of its settings, and says all that is missing', async () => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', MAIN], { env: { PATH: process.env['PATH'], OWNER_PASSWORD: 'short' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    child.stderr.on('data', (chunk) => (said += String(chunk)));
    expect(await new Promise((resolve) => child.once('exit', resolve))).toBe(1);
    expect(said).toContain('OWNER_PASSWORD');
    expect(said).toContain('HOOK_SECRET');
    expect(said).not.toContain('short');
  });
});
