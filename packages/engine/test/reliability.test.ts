import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AGENTS, apply, DAY, emptyState, Engine, HOUR, MINUTE, needsOwner, ServiceError, type Ask, type Event, type Settlement, type Slot, type State } from '@operations/engine';
import { MemoryStore } from '@operations/sandbox';
import { larkmere } from '../../../companies/larkmere.ts';
import { booked, pending, PHONE, quoted, says, WHO, want, world, type World } from './world.ts';

/** From the first message to the payment. It goes on after every cut, as somebody who turns the machine on again. */
async function story(w: World): Promise<void> {
  const steps: (() => Promise<unknown>)[] = [
    () => w.write(says({ want: want({ bedroom: 3 }) })),
    () => w.write(says({ want: want({}, { ceilings: true }), ...WHO })),
    () => w.engine.settle(pending(w), { how: 'approve' }),
    () => w.engine.run(),
    () => w.tap({ k: 'accept', version: 1 }),
    () => w.tap({ k: 'slot', start: w.job().slots[1]?.start ?? 0 }),
    // Two times, because the cut can be in the middle of the wait.
    () => w.until((w.job().visit?.slot.end ?? 0) + HOUR),
    () => w.until((w.job().visit?.slot.end ?? 0) + HOUR),
    () => w.engine.settle(pending(w), { how: 'done' }),
    () => w.pass(MINUTE),
    () => w.engine.pay({ external: 'pay-1', number: 2001, amount: 168_000 }),
    () => w.pass(MINUTE),
  ];
  for (const step of steps) {
    await step().catch(() => undefined);
    while (w.engine.halted) await w.restart();
  }
}

const outside = (w: World): unknown => ({
  heard: w.heard(),
  bookings: [...w.box.bookings.values()].map(({ slot }) => slot),
  invoices: [...w.box.invoices.values()].map(({ number, total }) => [number, total]),
  alerts: w.box.alerts.map(({ key }) => key.replace(/x\d+/, '')),
  closed: w.job().closed?.as,
});

describe('a power cut', () => {
  it('at any moment loses nothing and repeats nothing', async () => {
    const calm = await world();
    let calls = 0;
    calm.box.afterDoing = () => { calls += 1; };
    await story(calm);
    const expected = outside(calm);
    expect(calls).toBeGreaterThan(12);

    // Once after each thing that is done outside: it is done, and nobody had time to write it down.
    for (let cut = 1; cut <= calls; cut++) {
      const w = await world();
      let done = 0;
      w.box.afterDoing = () => { if (++done === cut) w.engine.halt(); };
      await story(w);
      expect({ cut, ...(outside(w) as object) }).toEqual({ cut, ...(expected as object) });
      // The service heard the same name again, and answered that it was already done.
      expect(Object.values(w.box.meters).reduce((sum, { repeated }) => sum + repeated, 0), `cut ${cut}`).toBeGreaterThan(0);
    }
  });

  it('two times in the same step is the same', async () => {
    const w = await world();
    let cuts = 0;
    w.box.afterDoing = (service) => { if (service === 'calendar' && cuts < 2) { cuts += 1; w.engine.halt(); } };
    await story(w);
    expect(w.box.bookings.size).toBe(1);
    expect(w.job().closed).toMatchObject({ as: 'paid' });
  });

  it('leaves the state exactly as reading the events again', async () => {
    const w = await booked();
    const state = emptyState(larkmere);
    for (const event of await w.store.load()) apply(state, event);
    expect(state).toEqual(w.engine.state);
  });
});

describe('a service that does not answer', () => {
  it('is tried three times, then everybody is told, and the work goes on by itself when it is back', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    w.box.off.add('calendar');
    await w.tap({ k: 'accept', version: 1 });
    await w.pass(MINUTE);
    expect(w.job().log.filter(({ type }) => type === 'failed')).toHaveLength(3);
    expect(w.engine.state.services.calendar.ok).toBe(false);
    expect(w.heard().at(-1)).toBe('down:calendar');
    expect(w.box.alerts.at(-1)).toMatchObject({ about: 'service', service: 'calendar', waiting: 1 });

    await w.pass(20 * MINUTE);
    // It is said once, however long it takes, and the service is not flooded with calls.
    expect(w.heard().filter((text) => text === 'down:calendar')).toHaveLength(1);
    expect(w.box.meters.calendar.calls).toBeLessThan(12);

    w.box.off.delete('calendar');
    await w.engine.tryAgain('calendar');
    expect(w.heard().at(-1)).toBe('times');
    expect(w.engine.state.services.calendar.ok).toBe(true);
  });

  it('comes back without anybody touching anything', async () => {
    const w = await world();
    w.box.off.add('ai');
    await w.write(says({ want: want({ bedroom: 1 }) }));
    await w.pass(3 * MINUTE);
    expect(w.heard()).toEqual(['hello + down:ai']);
    w.box.off.delete('ai');
    await w.pass(10 * MINUTE);
    expect(w.heard()).toEqual(['hello + down:ai', 'ask:ceilings']);
  });

  it('with the messages cut, what was written waits and arrives once and in order', async () => {
    const w = await world();
    w.box.off.add('messages');
    await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }), ...WHO }));
    await w.pass(10 * MINUTE);
    expect(w.heard()).toEqual([]);
    w.box.off.delete('messages');
    await w.pass(10 * MINUTE);
    expect(w.heard()).toEqual(['hello + quote']);
  });

  it('what an agent wrote does not go out after a person takes the conversation', async () => {
    const w = await world();
    w.box.off.add('messages');
    await w.write(says({ want: want({ bedroom: 1 }) }));
    await w.engine.takeOver(w.job().id);
    await w.engine.write(w.job().id, 'Hi, this is Nora.');
    w.box.off.delete('messages');
    await w.pass(10 * MINUTE);
    expect(w.heard()).toEqual(['Hi, this is Nora.']);
  });

  it('that takes too long counts as one that does not answer', async () => {
    const w = await world({ patience: 5 });
    const slow = await world({ patience: 5, services: { ...w.box.services, ai: { read: () => new Promise(() => undefined) } } });
    await slow.write(says({}));
    expect(slow.job().trouble).toMatchObject({ act: 'read', service: 'ai', attempts: 1 });
  });

  it('when the alerts fail, the jobs go on and the alert arrives later', async () => {
    const w = await world();
    w.box.off.add('alerts');
    await w.write(says({ want: want({ bedroom: 3 }, { ceilings: true }), ...WHO }));
    expect(w.heard().at(-1)).toContain('checking');
    expect(w.box.alerts).toEqual([]);
    w.box.off.delete('alerts');
    await w.pass(10 * MINUTE);
    expect(w.box.alerts).toHaveLength(1);
  });

  it('a disk that does not write stops the work, and nothing goes out', async () => {
    const w = await world();
    const append = w.store.append.bind(w.store);
    await w.engine.receive({ from: PHONE, text: says({ want: want({ bedroom: 1 }) }), external: 'a', lang: 'en' });
    w.store.append = () => Promise.reject(new Error('disk full'));
    w.now += 2_000;
    await w.engine.run();
    expect(w.heard()).toEqual([]);
    expect(w.problems.length).toBeGreaterThan(0);
    w.store.append = append;
    await w.restart();
    expect(w.heard()).toEqual(['hello + ask:ceilings']);
  });
});

describe('a message that was sent and never arrived', () => {
  const refs = (w: World): string[] => w.job().log.flatMap((event) => (event.type === 'delivered' ? [event.ref] : []));

  it('goes to a person, once', async () => {
    const w = await world();
    await w.write(says({ want: want({ bedroom: 1 }) }));
    await w.write(says({ want: want({}, { ceilings: false }) }));
    const [first = '', second = ''] = refs(w);
    expect(await w.engine.notDelivered({ ref: 'nobody', reason: 'x' })).toBe(false);
    expect(await w.engine.notDelivered({ ref: first, reason: 'undelivered (30003)' })).toBe(true);
    expect(await w.engine.notDelivered({ ref: first, reason: 'undelivered (30003)' })).toBe(false);
    // The next one is lost too: it is written, and it is the same decision.
    expect(await w.engine.notDelivered({ ref: second, reason: 'undelivered (30003)' })).toBe(true);
    await w.engine.run();
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'refused' }]);
    expect(w.job().messages.filter(({ from }) => from !== 'customer').map(({ dropped }) => dropped)).toEqual(['undelivered', 'undelivered']);
    // It is not sent again by itself, and it does not stop the rest.
    expect(w.heard()).toHaveLength(2);
    await w.engine.settle(pending(w), { how: 'let' });
    await w.write(says(WHO));
    expect(w.heard().at(-1)).toBe('quote');
  });

  it('of a job that ended is only written down', async () => {
    const w = await world();
    await w.write(says({ want: want({ bedroom: 1 }) }));
    await w.engine.close(w.job().id);
    expect(await w.engine.notDelivered({ ref: refs(w)[0] ?? '', reason: 'failed' })).toBe(true);
    expect(w.job().open).toEqual([]);
    expect(w.facts().at(-1)).toBe('refused');
  });
});

describe('a phone that the service blocks as soon as it asks for silence', () => {
  const blocked = (w: World): void => { w.box.services.messages.send = () => Promise.reject(new ServiceError('refused', 'The phone does not want messages')); };

  it('the goodbye does not arrive, and nobody has to look at it', async () => {
    const w = await quoted();
    blocked(w);
    await w.write(JSON.stringify({ asks: [{ k: 'stop' }] }));
    expect(w.job()).toMatchObject({ closed: { as: 'stopped' }, open: [] });
    expect(w.job().messages.at(-1)).toMatchObject({ dropped: 'refused' });
  });

  it('with work under way, the only thing to decide is how it goes on', async () => {
    const w = await booked();
    blocked(w);
    await w.write(JSON.stringify({ asks: [{ k: 'stop' }] }));
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'opted_out' }]);
  });

  it('and if a person writes to them later, that person knows that it did not arrive', async () => {
    const w = await booked();
    blocked(w);
    await w.write(JSON.stringify({ asks: [{ k: 'stop' }] }));
    await w.engine.settle(pending(w), { how: 'take' });
    await w.engine.write(w.job().id, 'We still come on Friday.');
    await w.engine.run();
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'refused' }]);
  });
});

describe('what arrives twice', () => {
  it('a message with the same name is read once', async () => {
    const w = await world();
    const message = { from: PHONE, text: says({ want: want({ bedroom: 1 }) }), external: 'same', lang: 'en' as const };
    expect(await w.engine.receive(message)).toMatchObject({ again: false });
    expect(await w.engine.receive(message)).toMatchObject({ again: true });
    await w.pass(MINUTE);
    expect(await w.engine.receive(message)).toMatchObject({ again: true });
    await w.pass(MINUTE);
    expect(w.heard()).toEqual(['hello + ask:ceilings']);
    expect(w.job().messages.filter(({ from }) => from === 'customer')).toHaveLength(1);
  });

  /** A job with its invoice sent, for $1,680. */
  const billed = async (): Promise<World> => {
    const w = await booked();
    await w.until((w.job().visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    return w;
  };
  const pay = async (w: World, external: string, amount: number, number = 2001, by?: 'owner'): Promise<void> => { await w.engine.pay({ external, number, amount, ...(by ? { by } : {}) }); await w.engine.run(); };
  const thanks = (w: World): number => w.heard().filter((text) => text === 'paid').length;

  it('a payment is counted once', async () => {
    const w = await billed();
    for (let n = 0; n < 3; n++) await pay(w, 'p-1', 168_000);
    expect(w.facts().filter((type) => type === 'paid')).toHaveLength(1);
    expect(thanks(w)).toBe(1);
    expect(w.job().closed?.as).toBe('paid');
  });

  it('another amount goes to the owner, once, with the amount', async () => {
    const w = await billed();
    for (let n = 0; n < 3; n++) await pay(w, 'p-0', 100_000);
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'amount', amount: 100_000 }]);
    expect(thanks(w)).toBe(0);
    await w.engine.settle(pending(w), { how: 'let' });
    await pay(w, 'p-1', 168_000);
    expect(thanks(w)).toBe(1);
  });

  it('other money for an invoice that was already paid goes to the owner too', async () => {
    const w = await billed();
    await pay(w, 'p-1', 168_000);
    for (let n = 0; n < 2; n++) await pay(w, 'p-2', 168_000);
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'twice', amount: 168_000 }]);
    await w.engine.settle(pending(w), { how: 'let' });
    await w.engine.run();
    expect(w.job().closed?.as).toBe('paid');
    expect(thanks(w)).toBe(1);
  });

  it('when the owner marked it by hand and then the bank tells it, it is the same money', async () => {
    const w = await billed();
    await pay(w, 'owner-2001', 168_000, 2001, 'owner');
    await pay(w, 'bank-77', 168_000);
    expect(w.job().open).toEqual([]);
    expect(w.job().closed?.as).toBe('paid');
    // Another amount is not the same money.
    await pay(w, 'bank-78', 5_000);
    expect(w.job().open).toMatchObject([{ why: 'twice' }]);
  });

  it('money for an old invoice does not pay the new one, although it is the same amount', async () => {
    const w = await billed();
    await pay(w, 'p-1', 168_000);
    await w.write(says({ want: want({ bedroom: 3 }, { ceilings: true }) }));
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.tap({ k: 'accept', version: w.job().quote?.version ?? 0 });
    await w.tap({ k: 'slot', start: w.job().slots[1]?.start ?? 0 });
    await w.until((w.job().visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    expect(w.job().invoice).toMatchObject({ number: 2002, total: 168_000 });
    await pay(w, 'p-2', 168_000, 2001);
    expect(w.job().paid).toBeUndefined();
    expect(w.job().open).toMatchObject([{ why: 'twice' }]);
  });

  it('a touch on an old quote does not accept the new one', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.write(says({ want: want({ bathroom: 1 }) }));
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.tap({ k: 'accept', version: 1 });
    expect(w.job().quote?.accepted).toBeUndefined();
    expect(w.heard().at(-1)).toBe('quote_again');
    await w.tap({ k: 'accept', version: 2 });
    expect(w.job().quote?.accepted).toBeDefined();
  });
});

describe('many at once', () => {
  it('300 customers write in the same second: each one gets one answer', async () => {
    const w = await world({ together: 16 });
    await Promise.all(Array.from({ length: 300 }, (_, i) => w.engine.receive({ from: `555-${i}`, text: says({ want: want({ bedroom: 1 + (i % 4) }) }), external: `m-${i}`, lang: 'en' })));
    await w.pass(MINUTE);
    expect(w.engine.state.jobs.size).toBe(300);
    for (let i = 0; i < 300; i++) expect(w.heard(`555-${i}`)).toEqual(['hello + ask:ceilings']);
    expect(new Set([...w.engine.state.jobs.values()].map(({ n }) => n)).size).toBe(300);
  });

  it('three want the same day and there are two crews: the third one chooses another', async () => {
    const w = await world();
    const phones = ['555-1', '555-2', '555-3'];
    for (const phone of phones) {
      await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }), ...WHO }), phone);
      await w.tap({ k: 'accept', version: 1 }, phone);
    }
    const start = w.job('555-1').slots[1]?.start ?? 0;
    await Promise.all(phones.map((from, i) => w.engine.receive({ from, text: 'that one', external: `s-${i}`, lang: 'en', tap: { k: 'slot', start } })));
    await w.pass(MINUTE);
    expect([...w.box.bookings.values()].filter(({ slot }) => slot.start === start)).toHaveLength(2);
    const third = phones.map((phone) => w.job(phone)).find(({ visit }) => !visit);
    expect(w.heard(third?.phone).at(-1)).toBe('taken');
    expect(third?.slots.some((slot) => slot.start === start)).toBe(false);
    expect(third?.slots).toHaveLength(3);
  });
});

/* ---------- any order of things ---------- */

const anAsk: fc.Arbitrary<Ask> = fc.oneof(
  // What needs a person goes more often: that is where two things can cross.
  { weight: 2, arbitrary: fc.constantFrom<Ask>({ k: 'unknown', text: 'Murals?' }, { k: 'person', why: 'damage' }, { k: 'note', text: 'The code is 4471.' }) },
  { weight: 4, arbitrary: fc.constantFrom<Ask>({ k: 'accept' }, { k: 'decline' }, { k: 'move' }, { k: 'cancel' }, { k: 'stop' }, { k: 'later' }, { k: 'paid' }, { k: 'hello' }, { k: 'thanks' }, { k: 'robot' }, { k: 'trick' }, { k: 'not_ours' }, { k: 'unclear' }, { k: 'person', why: 'asked' }, { k: 'topic', id: 'hours' }, { k: 'unknown', text: 'Murals?' }, { k: 'when', weekday: 4 }, { k: 'when' }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('discount' as const), percent: fc.integer({ min: 1, max: 100 }) }) },
);
const aReading = fc.record({
  asks: fc.array(anAsk, { maxLength: 2 }),
  want: fc.option(fc.record({ items: fc.array(fc.record({ id: fc.constantFrom('bedroom', 'kitchen', 'cabinet', 'door'), qty: fc.option(fc.integer({ min: 0, max: 5 })) }), { maxLength: 2 }), flags: fc.constantFrom({}, { ceilings: true }, { ceilings: false }), other: fc.constantFrom([], [{ en: 'garage floor', es: 'piso del garaje' }]), vague: fc.boolean() }), { nil: undefined }),
  name: fc.option(fc.constant('Dana Whitfield'), { nil: undefined }),
  address: fc.option(fc.constant('48 Alder Street'), { nil: undefined }),
});
type Move =
  | { do: 'write'; reading: object; phone: number } | { do: 'accept' | 'slot' | 'pay' | 'take' | 'give' | 'close' | 'restart'; phone: number }
  | { do: 'settle'; how: Settlement; phone: number } | { do: 'pass'; hours: number } | { do: 'rest' } | { do: 'break' | 'mend'; service: 'ai' | 'messages' | 'calendar' | 'payments' | 'alerts' }
  | { do: 'pause' | 'resume'; agent: 'desk' | 'sales' | 'scheduling' | 'billing' };
/** Mostly the first one, that is the one that has a story. */
const phone = fc.oneof({ weight: 4, arbitrary: fc.constant(0) }, { weight: 1, arbitrary: fc.integer({ min: 1, max: 2 }) });
const aMove: fc.Arbitrary<Move> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ do: fc.constant('write' as const), reading: aReading, phone }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constantFrom('accept' as const, 'slot' as const, 'pay' as const), phone }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constantFrom('take' as const, 'give' as const, 'close' as const, 'restart' as const), phone }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('settle' as const), phone, how: fc.constantFrom<Settlement>({ how: 'approve' }, { how: 'change', prices: [10_000, 20_000, 30_000, 40_000] }, { how: 'change', off: 5 }, { how: 'refuse' }, { how: 'take' }, { how: 'let' }, { how: 'seen' }, { how: 'done' }, { how: 'not_yet' }, { how: 'answer', text: 'Yes.', keep: true }) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('pass' as const), hours: fc.constantFrom(1, 26, 80) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('rest' as const) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constantFrom('break' as const, 'mend' as const), service: fc.constantFrom('ai' as const, 'messages' as const, 'calendar' as const, 'payments' as const, 'alerts' as const) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constantFrom('pause' as const, 'resume' as const), agent: fc.constantFrom('desk' as const, 'sales' as const, 'scheduling' as const, 'billing' as const) }) },
);

/** By chance, almost no story gets to the end. So each one begins at a different point of the first job. */
const POINTS: ((w: World) => Promise<unknown>)[] = [
  (w) => w.write(says({ want: want({ bedroom: 3 }, { ceilings: true }), ...WHO }), '555-0'),
  (w) => w.engine.settle(pending(w, '555-0'), { how: 'approve' }).then(() => w.engine.run()),
  (w) => w.tap({ k: 'accept', version: 1 }, '555-0'),
  (w) => w.tap({ k: 'slot', start: w.job('555-0').slots[1]?.start ?? 0 }, '555-0'),
  (w) => w.until((w.job('555-0').visit?.slot.end ?? 0) + HOUR),
  (w) => w.engine.settle(pending(w, '555-0'), { how: 'done' }).then(() => w.engine.run()),
  (w) => w.engine.pay({ external: 'p-0', number: 2001, amount: 168_000 }).then(() => w.engine.run()),
];

/** Reads the events one by one and says if one of them breaks a rule. */
function broken(events: Event[], bubbles: Map<string, { key: string; mine: boolean }[]>): string[] {
  const found: string[] = [];
  const state: State = emptyState(larkmere);
  const said = new Map<string, Event>();
  /** Those who said no, cancelled or asked for silence, until they want something again. */
  const no = new Set<string>();
  for (const event of events) {
    const before = event.job ? state.jobs.get(event.job) : undefined;
    if (before && event.type === 'said') {
      said.set(event.id, event);
      const goodbye = event.lines.some(({ say }) => say === 'stopped');
      if (before.hold && event.by !== 'owner' && !goodbye) found.push(`${event.by} wrote in a conversation that a person has`);
      if (state.paused.has(event.by as never)) found.push(`${event.by} wrote while paused`);
      const { card } = event;
      if (card?.kind === 'quote') {
        const { quote } = before;
        if (quote?.version !== card.version || quote.total === null) found.push('a quote without a price went out');
        else if (quote.sent === undefined && needsOwner(quote, state.rules)) found.push(`a quote of ${quote.total} went out without the owner`);
      }
    }
    if (before && event.type === 'invoiced' && (before.done === undefined || event.total !== before.quote?.total || before.quote.accepted === undefined)) found.push('an invoice for something that nobody accepted or finished');
    // They were told that a person would answer. A job does not end by itself with that promise in the air.
    if (before && event.type === 'closed' && (event.as === 'paid' || event.as === 'no_answer') && before.open.length > 0) found.push(`the job ended as ${event.as} while the owner had something to decide`);
    if (event.type === 'said' && before?.thanked && event.lines.some(({ say }) => say === 'paid')) found.push('thanked twice for the same payment');
    if (event.type === 'quoted' && event.total !== null && !Number.isSafeInteger(event.total)) found.push('half a cent');
    if (before?.closed?.as === 'stopped' && event.type === 'said' && before.unread.length === 0 && !before.log.slice(before.log.findLastIndex(({ type }) => type === 'closed') + 1).some(({ type }) => type === 'heard') && !event.lines.some(({ say }) => say === 'stopped')) found.push('wrote to somebody who asked for silence');
    if (event.type === 'booked' && (before?.visit?.slot.start ?? 0) <= event.at) found.push('a date in the past');
    if (event.job && event.type === 'nudged' && no.has(event.job)) found.push('insisted after a no');
    if (event.job && event.type === 'closed' && (event.as === 'declined' || event.as === 'cancelled' || event.as === 'stopped')) no.add(event.job);
    if (event.job && (event.type === 'accepted' || event.type === 'other_times' || event.type === 'quoted' || (event.type === 'read' && event.reading.want) || (event.type === 'reopened' && !event.aside))) no.delete(event.job);
    apply(state, event);
    const after = event.job ? state.jobs.get(event.job) : undefined;
    // Only when a job has ended, or the date is another one, what was accepted leaves its place to something new.
    if (before?.quote?.accepted !== undefined && !before.closed && !before.aside && JSON.stringify(after?.quote) !== JSON.stringify(before.quote)) found.push(`an accepted quote changed with ${event.type}`);
  }
  const numbers = events.flatMap((event) => (event.type === 'invoiced' ? [event.number] : []));
  if (new Set(numbers).size !== numbers.length) found.push('the same invoice number twice');
  for (const thread of bubbles.values()) {
    const keys = thread.filter(({ mine }) => !mine).map(({ key }) => key);
    if (new Set(keys).size !== keys.length) found.push('a message arrived twice');
    for (const key of keys) if (!said.has(key)) found.push('something arrived that nobody wrote down');
  }
  return found;
}

describe('anything, in any order', () => {
  it('never breaks a rule of the owner, and never stops moving', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: POINTS.length }), fc.array(aMove, { minLength: 5, maxLength: 40 }), async (point, moves) => {
        const w = await world();
        for (const step of POINTS.slice(0, point)) await step(w);
        let n = 0;
        for (const move of moves) {
          const from = 'phone' in move ? `555-${move.phone}` : '';
          const job = [...w.engine.state.jobs.values()].find((one) => one.phone === from);
          if (move.do === 'write') await w.write(JSON.stringify({ ...move.reading }), from);
          else if (move.do === 'accept' && job?.quote) await w.tap({ k: 'accept', version: job.quote.version }, from);
          else if (move.do === 'slot' && job?.slots[1]) await w.tap({ k: 'slot', start: job.slots[1].start }, from);
          else if (move.do === 'pay' && job?.invoice) await w.engine.pay({ external: `p-${++n}`, number: job.invoice.number, amount: job.invoice.total });
          else if (move.do === 'take' && job) await w.engine.takeOver(job.id);
          else if (move.do === 'give' && job) await w.engine.giveBack(job.id);
          else if (move.do === 'close' && job) await w.engine.close(job.id);
          else if (move.do === 'settle' && job?.open[0]) await w.engine.settle(job.open[0].id, move.how);
          else if (move.do === 'restart') await w.restart();
          // Here a job rests as soon as it ends. In a real company, a month later.
          else if (move.do === 'rest') await w.engine.rest(w.now + 1);
          else if (move.do === 'pass') await w.pass(move.hours * HOUR);
          else if (move.do === 'break') w.box.off.add(move.service);
          else if (move.do === 'mend') w.box.off.delete(move.service);
          else if (move.do === 'pause' || move.do === 'resume') await w.engine.setAgent(move.agent, move.do === 'resume');
          await w.engine.run();
        }
        expect(w.problems).toEqual([]);
        const events = await new MemoryStore(w.store.events).load();
        expect(broken(events, w.box.phones)).toEqual([]);
        // With everything working again, nothing is left half done.
        w.box.off.clear();
        for (const agent of AGENTS) await w.engine.setAgent(agent, true);
        await w.pass(DAY);
        for (const job of w.engine.state.jobs.values()) {
          const waits = job.hold || job.open.some(({ kind }) => kind === 'person') || (job.closed?.as ?? job.aside) === 'stopped' || job.closed?.as === 'by_owner';
          if (!waits) expect(job.messages.at(-1)?.from, `${job.id} has no answer`).not.toBe('customer');
          if (job.closed && job.done === undefined) expect(job.visit, `${job.id} ended and has a date`).toBeUndefined();
        }
        // No crew goes to a job that ended, and nobody waits for a crew that is not coming.
        const ahead = (slots: (Slot | undefined)[]): number[] => slots.flatMap((slot) => (slot && slot.start > w.now ? [slot.start] : [])).sort();
        expect(ahead([...w.box.bookings.values()].map(({ slot }) => slot))).toEqual(ahead([...w.engine.state.jobs.values()].map(({ visit }) => (visit?.ref ? visit.slot : undefined))));
        const again = await Engine.open({ company: larkmere, store: w.store, services: w.box.services, voice: () => '', now: () => w.now, id: () => 'z' });
        expect(again.state).toEqual(w.engine.state);
      }),
      { numRuns: Number(process.env['RUNS'] ?? 500) },
    );
  });
});
