import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, onTestFinished } from 'vitest';
import { apply, emptyState, type Event, type State } from '@operations/engine';
import { larkmere } from '../../../companies/larkmere.ts';
import { gateway, machine, MAIN, pause, type Gateway, type Machine } from './machine.ts';

async function open(): Promise<{ phone: Gateway; server: Machine }> {
  const phone = await gateway();
  const server = await machine({ messages: phone.url });
  onTestFinished(() => { server.stop(); phone.stop(); });
  await server.on();
  return { phone, server };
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
    const { phone, server } = await open();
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
    const { phone, server } = await open();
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
