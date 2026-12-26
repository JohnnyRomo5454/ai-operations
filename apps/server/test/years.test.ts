import { copyFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apply, DAY, emptyState, knows, type Event, type State } from '@operations/engine';
import { larkmere } from '../../../companies/larkmere.ts';
import { enter, listen, open, PHONE, type Opened } from './around.ts';

const OTHER = '+15550177';
const jobOf = (office: Opened, phone: string) => [...office.engine.state.jobs.values()].find((job) => job.phone === phone);
const older = async (get: (path: string) => Promise<Response>, find: string): Promise<{ state: State; found: string[] }> => {
  const { events } = (await (await get(`/api/older?find=${encodeURIComponent(find)}`)).json()) as { events: Event[] };
  const state = emptyState(larkmere);
  for (const event of events) if (!knows(state, event)) apply(state, event);
  return { state, found: [...state.jobs.keys()] };
};

/** Two jobs that ended two months ago, and one of now that has the last numbers. */
async function twoMonthsLater(): Promise<Opened> {
  const office = await open();
  await office.hears('Can you paint 1 bedroom? No ceilings. Dana Whitfield, 48 Alder Street', 'a');
  await office.hears('No thanks, I found somebody else', 'b');
  await office.hears('Can you paint the kitchen? No ceiling. José Núñez, 9 Birch Avenue', 'c', '+15550160');
  await office.hears('No thanks', 'd', '+15550160');
  await office.until(office.clock.now + 60 * DAY);
  await office.hears('Can you paint 2 doors?', 'e', OTHER);
  // The night comes, and with it the copy and the rest.
  await office.until(office.clock.now + DAY);
  return office;
}

describe('after two months', () => {
  it('what ended is not in the memory or in the screens, and it is found when somebody looks for it', async () => {
    const office = await twoMonthsLater();
    expect([...office.engine.state.jobs.values()].map(({ phone }) => phone)).toEqual([OTHER]);
    const { cookie, get } = await enter(office.base);
    const screen = await listen(office.base, cookie);
    await screen.until(office.engine.state.seq);
    expect(screen.state.jobs.size).toBe(1);
    // By name, by part of the phone, by address, without accents, or everything.
    for (const find of ['whitfield', '0142', 'alder dana', 'J-1001']) expect((await older(get, find)).found, find).toEqual(['J-1001']);
    expect((await older(get, 'jose nunez')).found).toEqual(['J-1002']);
    expect((await older(get, '')).found.sort()).toEqual(['J-1001', 'J-1002']);
    for (const find of ['nobody', '%', '_', "' OR 1=1 --", 'J-1003']) expect((await older(get, find)).found, find).toEqual([]);
    // Looking does not wake anybody up.
    expect(office.engine.state.jobs.size).toBe(1);
    expect((await fetch(`${office.base}/api/older?find=dana`)).status).toBe(401);
  });

  it('a customer who comes back finds their job, their page and their price list, and the screens too', async () => {
    const office = await twoMonthsLater();
    const { cookie } = await enter(office.base);
    const screen = await listen(office.base, cookie);
    await screen.until(office.engine.state.seq);
    await office.hears('Hi again! Can you paint 1 bathroom? No ceilings.', 'back');
    const job = jobOf(office, PHONE);
    expect(job?.id).toBe('J-1001');
    expect(office.outside.texts().at(-1)).toContain('$290.00');
    await screen.until(office.engine.state.seq);
    expect(screen.state.jobs.get('J-1001')).toEqual(job);
  });

  it('a window that was closed in between gets the whole job, and not only what is new', async () => {
    const office = await twoMonthsLater();
    const { cookie } = await enter(office.base);
    const first = await listen(office.base, cookie);
    await first.until(office.engine.state.seq);
    first.stop();
    await office.hears('Hi again! Can you paint 1 bathroom?', 'back');
    const second = await listen(office.base, cookie, first.state.seq, first.state);
    await second.until(office.engine.state.seq);
    expect(second.state.jobs.get('J-1001')).toEqual(jobOf(office, PHONE));
    expect(second.state.jobs.get('J-1003')).toEqual(jobOf(office, OTHER));
  });

  it('a server that opens again does not load what rests, and goes on with the numbers', async () => {
    const before = await twoMonthsLater();
    const { outside, clock, data } = before;
    await before.close();
    const after = await open({ outside, clock, data });
    expect(after.engine.state.jobs.size).toBe(1);
    await after.hears('Can you paint 1 door?', 'new', '+15550199');
    expect(jobOf(after, '+15550199')?.id).toBe('J-1004');
    await after.hears('I changed my mind: 1 bathroom, no ceilings', 'back');
    expect(jobOf(after, PHONE)?.id).toBe('J-1001');
  });

  it('the company goes back to the copy of one night, as the guide says', async () => {
    const before = await open();
    await before.hears('Can you paint 1 bedroom? No ceilings. Dana Whitfield, 48 Alder Street', 'a');
    await before.until(before.clock.now + DAY);
    const known = structuredClone(before.engine.state.jobs.get('J-1001'));
    await before.hears('Can you paint 2 doors?', 'b', OTHER);
    const { outside, clock, data } = before;
    await before.close();
    // The steps of docs/run.md.
    for (const file of ['operations.db', 'operations.db-wal', 'operations.db-shm']) rmSync(join(data, file), { force: true });
    copyFileSync(join(data, 'copies', readdirSync(join(data, 'copies')).at(-1) ?? ''), join(data, 'operations.db'));
    const after = await open({ outside, clock, data });
    expect([...after.engine.state.jobs.keys()]).toEqual(['J-1001']);
    expect(after.engine.state.jobs.get('J-1001')?.quote).toEqual(known?.quote);
    // Whoever wrote after that copy writes again, and the work goes on.
    await after.hears('Can you paint 2 doors?', 'c', OTHER);
    expect(jobOf(after, OTHER)?.id).toBe('J-1002');
  });

  it('what happens while a window gets a long history waits for its turn', async () => {
    const office = await open();
    for (let n = 0; n < 120; n++) await office.hook('messages', { from: `+1555${String(2_000_000 + n)}`, text: 'Can you paint 1 bedroom?', id: `m${n}` });
    office.clock.now += 2_000;
    await office.quiet();
    const { cookie } = await enter(office.base);
    const screens = await Promise.all(Array.from({ length: 5 }, () => listen(office.base, cookie)));
    await Promise.all(Array.from({ length: 40 }, (_one, n) => office.hook('messages', { from: `+1555${String(2_000_000 + n)}`, text: 'No ceilings', id: `n${n}` })));
    office.clock.now += 2_000;
    await office.quiet();
    for (const screen of screens) {
      await screen.until(office.engine.state.seq);
      expect(screen.state).toEqual(office.engine.state);
    }
  });
});
