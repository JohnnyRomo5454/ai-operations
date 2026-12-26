import { describe, expect, it } from 'vitest';
import { DAY, HOUR, type Ask } from '@operations/engine';
import { asks, booked, pending, quoted, says, want, WHO, world, type World } from './world.ts';

/* A job at each of its moments. */
const started = async (): Promise<World> => { const w = await world(); await w.write(says({ want: want({ bedroom: 3 }) })); return w; };
const sent = async (): Promise<World> => { const w = await quoted(); await w.engine.settle(pending(w), { how: 'approve' }); await w.engine.run(); return w; };
const days = async (): Promise<World> => { const w = await sent(); await w.tap({ k: 'accept', version: 1 }); return w; };
const done = async (): Promise<World> => { const w = await booked(); await w.until((w.job().visit?.slot.end ?? 0) + HOUR); await w.engine.settle(pending(w), { how: 'done' }); await w.engine.run(); return w; };
const paid = async (): Promise<World> => { const w = await done(); await w.engine.pay({ external: 'p-1', number: 2001, amount: 168_000 }); await w.engine.run(); return w; };
const after = (before: () => Promise<World>, ...what: Ask[]) => async (): Promise<World> => { const w = await before(); await w.write(asks(...what)); return w; };
const silent = (before: () => Promise<World>) => async (): Promise<World> => { const w = await before(); await w.pass(20 * DAY); return w; };

const MOMENTS: Record<string, () => Promise<World>> = {
  'nobody wrote yet': () => world(), 'half asked': started, 'the quote is being checked': () => quoted(), 'the quote is sent': sent, 'choosing a day': days, 'booked': () => booked(), 'the invoice is sent': done, 'paid': paid,
  'said no': after(sent, { k: 'decline' }), 'cancelled the quote': after(sent, { k: 'cancel' }), 'cancelled the date': after(booked, { k: 'cancel' }), 'asked for silence': after(sent, { k: 'stop' }),
  'never answered what was missing': silent(started), 'never answered the quote': silent(sent), 'never chose a day': silent(days),
  'the owner closed it': async () => { const w = await booked(); await w.engine.close(w.job().id); await w.engine.run(); return w; },
  'said no, and then asked something': async () => after(after(sent, { k: 'decline' }), { k: 'unknown', text: 'Do you paint murals?' })(),
  'paid, and then asked something': async () => after(paid, { k: 'unknown', text: 'Do you paint murals?' })(),
};
const slotOf = (w: World): number => [...w.engine.state.jobs.values()][0]?.slots[1]?.start ?? w.now + 3 * DAY;
const MESSAGES: Record<string, string | ((w: World) => string)> = {
  ...Object.fromEntries((['accept', 'decline', 'move', 'cancel', 'stop', 'later', 'paid', 'lines', 'news', 'visit', 'hello', 'thanks', 'fine', 'robot', 'trick', 'not_ours', 'unclear', 'when'] as const).map((k) => [k, asks({ k })])),
  'a topic': asks({ k: 'topic', id: 'hours' }), 'a new question': asks({ k: 'unknown', text: 'What?' }), 'a note for the crew': asks({ k: 'note', text: 'The code is 4471.' }), 'a discount': asks({ k: 'discount' }), '10% off': asks({ k: 'discount', percent: 10 }), 'a person': asks({ k: 'person', why: 'asked' }),
  'one of the days': (w) => asks({ k: 'slot', start: slotOf(w) }), 'another day': asks({ k: 'when', weekday: 1 }), 'nothing': says({}), 'more work': says({ want: want({ kitchen: 1 }) }), 'an extra': says({ want: want({}, { trim: true }) }), 'the same work': says({ want: want({ bedroom: 3 }, { ceilings: true }) }),
  'their name': says(WHO), 'another address': says({ address: '7 Other Street' }), 'a whole house': says({ want: { ...want({}), vague: true } }),
};
/** After asking for silence, these get none. */
const QUIET = new Set(['decline', 'cancel', 'stop', 'later', 'thanks', 'fine', 'trick', 'unclear', 'nothing', 'their name', 'another address']);

describe('whoever writes gets an answer', () => {
  it.each(Object.keys(MOMENTS))('%s', async (moment) => {
    for (const [name, message] of Object.entries(MESSAGES)) {
      const w = await (MOMENTS[moment] as () => Promise<World>)();
      const first = w.engine.state.jobs.size === 0;
      const heard = first ? 0 : w.heard().length;
      const { quote, closed, aside } = first ? { quote: undefined, closed: undefined, aside: undefined } : w.job();
      await w.write(typeof message === 'string' ? message : message(w));
      const answers = w.heard().length - heard;
      if (moment === 'asked for silence' && QUIET.has(name)) expect(answers, `${moment}: ${name}`).toBe(0);
      else expect(answers, `${moment}: ${name}`).toBeGreaterThan(0);
      // What was accepted stays as it was. Only when a job has ended, more work is another job.
      if (quote?.accepted !== undefined && !closed && !aside) expect(w.job().quote, `${moment}: ${name}`).toEqual(quote);
      expect(w.problems).toEqual([]);
    }
  });
});

describe('they go on writing', () => {
  it('one more room before the quote: it is asked again, with everything', async () => {
    const w = await started();
    await w.write(says({ want: want({ kitchen: 1 }) }));
    expect(w.heard().at(-1)).toBe('ask:ceilings');
    expect(w.lines().at(-1)).toMatchObject({ want: { items: [{ id: 'bedroom', qty: 3 }, { id: 'kitchen', qty: 1 }] } });
  });

  it('they said no, and then yes: it is the same quote', async () => {
    const w = await after(sent, { k: 'decline' })();
    expect(w.job().closed?.as).toBe('declined');
    await w.write(asks({ k: 'accept' }));
    expect(w.job().closed).toBeUndefined();
    expect(w.heard().at(-1)).toBe('times');
  });

  it('they said no, and then without the ceilings: it is another quote', async () => {
    const w = await after(sent, { k: 'decline' })();
    await w.write(says({ want: want({}, { ceilings: false }) }));
    expect(w.job().closed).toBeUndefined();
    expect(w.job().quote).toMatchObject({ version: 2, total: 126_000 });
  });

  it('they said no, and then with less: it is the same job, and with something new it is another one', async () => {
    const less = await after(sent, { k: 'decline' })();
    await less.write(says({ want: want({ bedroom: 2 }) }));
    expect(less.job().quote).toMatchObject({ version: 2, total: 112_000 });
    const other = await after(sent, { k: 'decline' })();
    await other.write(says({ want: want({ bathroom: 1 }) }));
    expect(other.job().want.items).toEqual([{ id: 'bathroom', qty: 1 }]);
    const late = await silent(after(sent, { k: 'decline' }))();
    await late.pass(20 * DAY);
    await late.write(says({ want: want({ bedroom: 2 }) }));
    expect(late.job().want).toMatchObject({ items: [{ id: 'bedroom', qty: 2 }], flags: {} });
  });

  it('they said no, and then a question: they get the answer, and nobody insists with the quote', async () => {
    const w = await after(after(sent, { k: 'decline' }), { k: 'unknown', text: 'Do you paint murals?' })();
    expect(w.job()).toMatchObject({ aside: 'declined', open: [{ kind: 'answer' }] });
    await w.pass(3 * DAY);
    await w.engine.settle(pending(w), { how: 'answer', text: 'Yes, we do.', keep: false });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('Yes, we do.');
    expect(w.job().closed?.as).toBe('declined');
    await w.pass(20 * DAY);
    expect(w.heard().at(-1)).toBe('Yes, we do.');
  });

  it('they said no, and then a better price: with it, the quote goes out again', async () => {
    const w = await after(after(sent, { k: 'decline' }), { k: 'discount' })();
    await w.engine.settle(pending(w), { how: 'change', off: 10 });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('quote');
    expect(w.job()).toMatchObject({ closed: undefined, aside: undefined, quote: { off: 10 } });
  });

  it('they cancelled the date, and then want another one', async () => {
    const w = await after(booked, { k: 'cancel' })();
    expect(w.box.bookings.size).toBe(0);
    await w.write(asks({ k: 'when', weekday: 1 }));
    expect(w.heard().at(-1)).toBe('times');
    await w.tap({ k: 'slot', start: w.job().slots[0]?.start ?? 0 });
    expect(w.heard().at(-1)).toBe('booked');
    expect(w.box.bookings.size).toBe(1);
  });

  it('they choose a day when it has passed: it is not booked', async () => {
    const w = await days();
    const [first] = w.job().slots;
    await w.until((first?.start ?? 0) + HOUR);
    await w.tap({ k: 'slot', start: first?.start ?? 0 });
    expect(w.box.bookings.size).toBe(0);
    expect(w.heard().at(-1)).toBe('times');
    for (const { start } of w.job().slots) expect(start).toBeGreaterThan(w.now);
  });

  it('they give another address with a date: a person changes it, because the calendar has the first one', async () => {
    const w = await booked();
    await w.write(says({ address: '48 alder street.' }));
    expect(w.job().open).toEqual([]);
    await w.write(says({ address: '7 Other Street' }));
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'new_address' }]);
  });
});

describe('a note for the crew', () => {
  it('gets to a person, and stops nothing', async () => {
    const w = await sent();
    await w.write(asks({ k: 'note', text: 'The code of the gate is 4471.' }));
    expect(w.heard().at(-1)).toBe('passing_on');
    expect(w.job().open).toMatchObject([{ kind: 'note', question: 'The code of the gate is 4471.' }]);
    await w.tap({ k: 'accept', version: 1 });
    expect(w.heard().at(-1)).toBe('times');
    const heard = w.heard().length;
    await w.engine.settle(pending(w), { how: 'seen' });
    await w.engine.run();
    expect(w.job()).toMatchObject({ open: [], hold: false });
    expect(w.heard()).toHaveLength(heard);
  });
});

describe('silence with work under way', () => {
  it('the agents stop, a person follows, and no agent can be let in', async () => {
    const w = await after(booked, { k: 'stop' })();
    expect(w.heard().at(-1)).toBe('stopped');
    expect(w.job()).toMatchObject({ hold: true, closed: undefined, open: [{ kind: 'person', why: 'opted_out' }] });
    expect(await w.engine.settle(pending(w), { how: 'let' })).toBe(false);
    await w.engine.settle(pending(w), { how: 'take' });
    await w.pass(30 * DAY);
    expect(w.heard().at(-1)).toBe('stopped');
    expect(w.box.bookings.size).toBe(1);
  });
});

describe('the owner closes a job', () => {
  it('that has a date: the day is free again, and the customer hears nothing', async () => {
    const w = await booked();
    const heard = w.heard().length;
    await w.engine.close(w.job().id);
    await w.engine.run();
    expect(w.box.bookings.size).toBe(0);
    expect(w.job()).toMatchObject({ closed: { as: 'by_owner' }, visit: undefined });
    expect(w.heard()).toHaveLength(heard);
  });

  it('while the calendar does not answer: the day is free when it is back', async () => {
    const w = await booked();
    const heard = w.heard().length;
    w.box.off.add('calendar');
    await w.engine.close(w.job().id);
    await w.pass(HOUR);
    expect(w.box.bookings.size).toBe(1);
    w.box.off.delete('calendar');
    await w.pass(HOUR);
    expect(w.box.bookings.size).toBe(0);
    expect(w.heard()).toHaveLength(heard);
  });

  it('when the calendar took the day and its answer was lost: the day is free too', async () => {
    const w = await days();
    const start = w.job().slots[1]?.start ?? 0;
    // The day is in the calendar, and nobody here knows it yet.
    w.box.afterDoing = (service) => { if (service === 'calendar') { w.box.off.add('calendar'); throw new Error('The line was cut'); } };
    await w.tap({ k: 'slot', start });
    expect(w.box.bookings.size).toBe(1);
    expect(w.job().visit?.ref).toBeUndefined();
    await w.engine.close(w.job().id);
    w.box.afterDoing = undefined;
    w.box.off.delete('calendar');
    await w.pass(HOUR);
    expect(w.box.bookings.size).toBe(0);
    expect(w.job().visit).toBeUndefined();
  });

  it('and then the payment arrives: it is counted, and they get the thanks', async () => {
    const w = await done();
    await w.engine.close(w.job().id);
    await w.engine.pay({ external: 'p-1', number: 2001, amount: 168_000 });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('paid');
    expect(w.job().closed?.as).toBe('paid');
  });
});
