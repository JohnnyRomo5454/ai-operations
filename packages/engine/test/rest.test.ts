import { describe, expect, it } from 'vitest';
import { DAY, HOUR, MINUTE, type Event } from '@operations/engine';
import { pending, PHONE, says, WHO, want, world, type World } from './world.ts';

const OTHER = '555-0177';
/** A job of one bathroom, from the first message to the payment. */
async function paid(w: World, from: string): Promise<void> {
  await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }), ...WHO }), from);
  await w.tap({ k: 'accept', version: 1 }, from);
  await w.tap({ k: 'slot', start: w.job(from).slots[0]?.start ?? 0 }, from);
  await w.until((w.job(from).visit?.slot.end ?? 0) + HOUR);
  await w.engine.settle(pending(w, from), { how: 'done' });
  await w.engine.run();
  await w.engine.pay({ external: `pay-${from}`, number: w.job(from).invoice?.number ?? 0, amount: 29_000 });
  await w.engine.run();
}

describe('jobs that ended long ago', () => {
  it('leave the memory, and come back whole when the customer writes again', async () => {
    const w = await world();
    await paid(w, PHONE);
    await paid(w, OTHER);
    await w.pass(40 * DAY);
    const before = structuredClone(w.job(PHONE));
    expect(await w.engine.rest(w.now - 30 * DAY)).toBe(1);
    expect([...w.engine.state.jobs.values()].map(({ phone }) => phone)).toEqual([OTHER]);
    await w.restart();
    expect(w.engine.state.jobs.size).toBe(1);

    const told: Event[] = [];
    w.engine.subscribe((events) => told.push(...events));
    await w.write(says({ want: want({ kitchen: 1 }, { ceilings: false }) }), PHONE);
    const after = w.job(PHONE);
    expect(after.id).toBe(before.id);
    expect(after.log.slice(0, before.log.length)).toEqual(before.log);
    // It is known who they are: nobody says hello again or asks for the address.
    expect(w.heard(PHONE).at(-1)).toBe('quote');
    // Whoever looks from a screen gets first what they did not have, and then what is new.
    const numbers = told.filter(({ job }) => job === before.id).map(({ seq }) => seq);
    expect(numbers).toEqual(after.log.map(({ seq }) => seq));
    expect(new Set(w.store.events.map(({ seq }) => seq)).size).toBe(w.store.events.length);
  });

  it('do not read again a message of then', async () => {
    const w = await world();
    await w.engine.receive({ from: PHONE, text: says({ asks: [{ k: 'decline' }] }), external: 'then', lang: 'en' });
    await w.pass(HOUR);
    await w.engine.close(w.job(PHONE).id);
    await w.write(says({ want: want({ bedroom: 1 }) }), OTHER);
    await w.pass(40 * DAY);
    expect(await w.engine.rest(w.now - 30 * DAY)).toBe(1);
    expect(await w.engine.receive({ from: PHONE, text: 'Hi', external: 'then', lang: 'en' })).toMatchObject({ again: true });
    expect(w.job(PHONE).messages.filter(({ from }) => from === 'customer')).toHaveLength(1);
  });

  it('never give their numbers to somebody else, although all of them rest', async () => {
    const w = await world();
    for (const from of ['555-1', '555-2', '555-3']) await paid(w, from);
    // The last one never got to an invoice.
    await w.write(says({ asks: [{ k: 'decline' }] }), '555-4');
    await w.engine.close(w.job('555-4').id);
    await w.pass(60 * DAY);
    expect(await w.engine.rest(w.now - 30 * DAY)).toBe(2);
    await w.restart();
    await paid(w, '555-5');
    const jobs = w.store.events.flatMap((event) => (event.type === 'opened' ? [event.n] : []));
    const invoices = w.store.events.flatMap((event) => (event.type === 'invoiced' ? [event.number] : []));
    expect(jobs).toEqual([1001, 1002, 1003, 1004, 1005]);
    expect(invoices).toEqual([2001, 2002, 2003, 2004]);
    expect(w.store.events.map(({ seq }) => seq)).toEqual(w.store.events.map((_one, n) => n + 1));
  });

  it('never give the number of an invoice again, although its customer asked for more work and said no', async () => {
    const w = await world();
    await paid(w, PHONE);
    // With more work, the job forgets the invoice that was already paid. Its number was used all the same.
    await w.write(says({ want: want({ bedroom: 1 }, { ceilings: false }) }), PHONE);
    await w.write(says({ asks: [{ k: 'decline' }] }), PHONE);
    await w.write(says({ asks: [{ k: 'decline' }] }), OTHER);
    await w.pass(60 * DAY);
    await w.engine.rest(w.now - 30 * DAY);
    await w.restart();
    await paid(w, '555-3');
    expect(w.store.events.flatMap((event) => (event.type === 'invoiced' ? [event.number] : []))).toEqual([2001, 2002]);
  });

  it('take a payment that arrives very late', async () => {
    const w = await world();
    await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }), ...WHO }));
    await w.tap({ k: 'accept', version: 1 });
    await w.tap({ k: 'slot', start: w.job().slots[0]?.start ?? 0 });
    await w.until((w.job().visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    await w.engine.close(w.job().id);
    await paid(w, OTHER);
    await w.pass(40 * DAY);
    expect(await w.engine.rest(w.now - 30 * DAY)).toBe(1);
    expect(await w.engine.pay({ external: 'late', number: 2001, amount: 29_000 })).toBe(true);
    expect(w.job().paid).toBe(w.now);
    expect(await w.engine.pay({ external: 'nobody', number: 9_999, amount: 1 })).toBe(false);
  });

  it('stay when something is still pending, however old it is', async () => {
    const w = await world();
    await w.write(says({ want: want({ bedroom: 3 }, { ceilings: true }), ...WHO }));
    await w.engine.takeOver(w.job().id);
    w.box.off.add('messages');
    await w.write(says({ want: want({ bedroom: 1 }) }), OTHER);
    await w.engine.close(w.job(OTHER).id);
    await w.write(says({ want: want({ bedroom: 1 }) }), '555-9');
    await w.pass(MINUTE);
    // One is open, another has a message that has not left, and the last one has the last number.
    expect(await w.engine.rest(w.now + 90 * DAY)).toBe(0);
    expect(w.engine.state.jobs.size).toBe(3);
  });

  it('with two messages at the same moment, come back once', async () => {
    const w = await world();
    await paid(w, PHONE);
    await paid(w, OTHER);
    await w.pass(40 * DAY);
    await w.engine.rest(w.now - 30 * DAY);
    const results = await Promise.all(['a', 'b', 'a'].map((external) => w.engine.receive({ from: PHONE, text: says({ asks: [{ k: 'hello' }] }), external, lang: 'en' })));
    expect(new Set(results.map((one) => one?.job)).size).toBe(1);
    expect(results.map((one) => one?.again)).toEqual([false, false, true]);
    expect(w.job(PHONE).log.map(({ seq }) => seq)).toEqual([...new Set(w.job(PHONE).log.map(({ seq }) => seq))]);
  });
});
