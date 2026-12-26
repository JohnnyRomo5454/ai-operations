import { describe, expect, it } from 'vitest';
import { DAY, dayAt, HOUR, local } from '@operations/engine';
import { asks, booked, pending, quoted, says, WHO, want, world, ZONE, type World } from './world.ts';

describe('from the first message to the payment', () => {
  it('goes through every step, and stops where a person has to decide', async () => {
    const w = await world();
    await w.write(says({ want: want({ bedroom: 3 }) }));
    expect(w.heard()).toEqual(['hello + ask:ceilings']);
    await w.write(says({ want: want({}, { ceilings: true }) }));
    expect(w.heard().at(-1)).toBe('ask:contact');
    await w.write(says(WHO));

    // $1,680.00 is above the limit: the customer knows that a person is looking at it, and has no price yet.
    expect(w.job().quote).toMatchObject({ version: 1, total: 168_000, approved: false });
    expect(w.job().quote?.sent).toBeUndefined();
    expect(w.job().open).toMatchObject([{ kind: 'quote', by: 'sales', version: 1 }]);
    expect(w.heard().at(-1)).toBe('checking');
    expect(w.box.alerts).toMatchObject([{ about: 'decision', again: false }]);

    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('quote');
    await w.tap({ k: 'accept', version: 1 });
    expect(w.heard().at(-1)).toBe('times');
    const slots = w.job().slots;
    expect(slots).toHaveLength(3);
    for (const slot of slots) expect(local(slot.start, ZONE)).toMatchObject({ h: 8, mi: 0 });

    await w.tap({ k: 'slot', start: slots[1]?.start ?? 0 });
    expect(w.heard().at(-1)).toBe('booked');
    expect(w.box.bookings.size).toBe(1);

    await w.until((slots[1]?.start ?? 0) - HOUR);
    expect(w.heard().at(-1)).toBe('visit_soon');
    await w.until((slots[1]?.end ?? 0) + HOUR);
    expect(w.job().open).toMatchObject([{ kind: 'done' }]);
    // No invoice goes out until a person says that the work is done.
    expect(w.box.invoices.size).toBe(0);

    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('invoice');
    await w.engine.pay({ external: 'pay-1', number: 2001, amount: 168_000 });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('paid');
    expect(w.job().closed).toMatchObject({ as: 'paid' });
    expect(w.problems).toEqual([]);
  });

  it('sends by itself a quote under the limit', async () => {
    const w = await world();
    await w.write(says({ want: want({ bathroom: 2 }, { ceilings: false }), ...WHO }));
    expect(w.job().quote).toMatchObject({ total: 58_000 });
    expect(w.job().open).toEqual([]);
    expect(w.heard()).toEqual(['hello + quote']);
  });

  it('answers the questions and asks what is missing in the same message', async () => {
    const w = await world();
    await w.write(says({ want: want({ bedroom: 1 }), asks: [{ k: 'topic', id: 'insured' }] }));
    expect(w.heard()).toEqual(['hello + topic:insured + ask:ceilings']);
    await w.write(asks({ k: 'topic', id: 'pets' }));
    expect(w.heard().at(-1)).toBe('topic:pets + ask:ceilings:again');
  });

  it('answers once to several messages in a row', async () => {
    const w = await world();
    for (const [i, text] of [says({ asks: [{ k: 'hello' }] }), says({ want: want({ kitchen: 1 }) }), says({ asks: [{ k: 'topic', id: 'hours' }] })].entries()) {
      await w.engine.receive({ from: '555-0142', text, external: `quick-${i}`, lang: 'en' });
      await w.engine.run();
      w.now += 400;
    }
    expect(w.heard()).toEqual([]);
    await w.pass(2_000);
    expect(w.heard()).toEqual(['hello + topic:hours + ask:ceilings']);
  });
});

describe('two decisions of the same conversation', () => {
  it('after taking the conversation with one, no agent writes because of the other', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.write(asks({ k: 'unknown', text: 'Do you paint murals?' }));
    await w.write(asks({ k: 'discount', percent: 10 }));
    const [question, discount] = w.job().open;
    const before = w.heard().length;
    await w.engine.settle(question?.id ?? '', { how: 'take' });
    await w.engine.settle(discount?.id ?? '', { how: 'refuse' });
    await w.engine.run();
    expect(w.heard()).toHaveLength(before);
    expect(w.job().open).toEqual([]);
    await w.engine.write(w.job().id, 'We don’t paint murals, and that is our best price.');
    await w.engine.giveBack(w.job().id);
    await w.engine.run();
    expect(w.heard()).toHaveLength(before + 1);
  });
});

describe('somebody who already paid and writes again', () => {
  const paid = async (): Promise<World> => {
    const w = await booked();
    await w.until((w.job().visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    await w.engine.pay({ external: 'p-1', number: 2001, amount: 168_000 });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('paid');
    return w;
  };
  const thanks = (w: World): number => w.heard().filter((text) => text === 'paid').length;

  it('with a complaint: a person sees it, and nobody thanks them again for the payment', async () => {
    const w = await paid();
    await w.write(asks({ k: 'person', why: 'damage' }));
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'damage' }]);
    await w.engine.settle(pending(w), { how: 'let' });
    await w.engine.run();
    expect(w.job().closed?.as).toBe('paid');
    expect(thanks(w)).toBe(1);
  });

  it('with a question that nobody knows: they get the answer of the owner, and that is all', async () => {
    const w = await paid();
    await w.write(asks({ k: 'unknown', text: 'Do you paint murals?' }));
    await w.engine.settle(pending(w), { how: 'answer', text: 'Yes, we do.', keep: false });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('Yes, we do.');
    expect(w.job().closed?.as).toBe('paid');
    expect(thanks(w)).toBe(1);
  });

  it('and one who pays while a question of theirs is waiting gets the thanks now, and the answer later', async () => {
    const w = await booked();
    await w.until((w.job().visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    await w.write(asks({ k: 'unknown', text: 'Do you paint murals?' }));
    await w.engine.pay({ external: 'p-1', number: 2001, amount: 168_000 });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('paid');
    expect(w.job().closed).toBeUndefined();
    await w.pass(3 * DAY);
    expect(thanks(w)).toBe(1);
    await w.engine.settle(pending(w), { how: 'answer', text: 'Yes, we do.', keep: false });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('Yes, we do.');
    expect(w.job().closed?.as).toBe('paid');
  });

  it('and the owner writes to them and hands the conversation back', async () => {
    const w = await paid();
    await w.write(asks({ k: 'person', why: 'asked' }));
    await w.engine.settle(pending(w), { how: 'take' });
    await w.engine.write(w.job().id, 'I will call you.');
    await w.engine.giveBack(w.job().id);
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('I will call you.');
    expect(w.job().closed?.as).toBe('paid');
  });

  it('for more work: it is another job, with its own thanks', async () => {
    const w = await paid();
    await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }) }));
    await w.tap({ k: 'accept', version: w.job().quote?.version ?? 0 });
    await w.tap({ k: 'slot', start: w.job().slots[1]?.start ?? 0 });
    await w.until((w.job().visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    await w.engine.pay({ external: 'p-2', number: 2002, amount: 29_000 });
    await w.engine.run();
    expect(thanks(w)).toBe(2);
  });
});

describe('what the owner decides', () => {
  it('another price makes another version, and that is the one that goes out', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'change', prices: [40_000, null] });
    await w.engine.run();
    expect(w.job().quote).toMatchObject({ version: 2, total: 162_000, approved: true });
    expect(w.job().quote?.sent).toBeDefined();
  });

  it('a percent off is rounded to the cent, in one place', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'change', off: 7 });
    expect(w.job().quote).toMatchObject({ off: 7, total: 156_240 });
  });

  it('work that is not in the price list waits for a price, and then goes out without a second question', async () => {
    const w = await world();
    await w.write(says({ want: want({ bedroom: 1 }, { ceilings: false }, ['the garage floor']), ...WHO }));
    expect(w.job().open).toMatchObject([{ kind: 'price' }]);
    expect(w.job().quote?.total).toBeNull();
    await w.engine.settle(pending(w), { how: 'change', prices: [null, 90_000] });
    await w.engine.run();
    expect(w.job().quote).toMatchObject({ total: 132_000, approved: true });
    expect(w.heard().at(-1)).toBe('quote');
  });

  it('a decision is answered once', async () => {
    const w = await quoted();
    const id = pending(w);
    expect(await w.engine.settle(id, { how: 'approve' })).toBe(true);
    expect(await w.engine.settle(id, { how: 'approve' })).toBe(false);
    expect(await w.engine.settle(id, { how: 'refuse' })).toBe(false);
    await w.engine.run();
    expect(w.heard().filter((text) => text === 'quote')).toHaveLength(1);
  });

  it('an approval is only for the quote that was on the screen', async () => {
    const w = await quoted();
    const old = pending(w);
    await w.write(says({ want: want({ kitchen: 1 }) }));
    expect(w.job().quote).toMatchObject({ version: 2, approved: false, total: 230_000 });
    expect(await w.engine.settle(old, { how: 'approve' })).toBe(false);
    await w.engine.run();
    expect(w.job().quote?.sent).toBeUndefined();
    expect(w.job().open).toMatchObject([{ kind: 'quote', version: 2 }]);
  });

  it('a discount is never given by an agent above its limit', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.write(asks({ k: 'discount', percent: 90 }));
    expect(w.job().open).toMatchObject([{ kind: 'discount', percent: 90 }]);
    expect(w.job().quote).toMatchObject({ version: 1, off: 0 });
    await w.engine.settle(pending(w), { how: 'change', off: 5 });
    await w.engine.run();
    expect(w.job().quote).toMatchObject({ version: 2, off: 5, total: 159_600 });
    expect(w.heard().at(-1)).toBe('quote');

    await w.engine.setRule('discountLimit', 10);
    await w.write(asks({ k: 'discount', percent: 10 }));
    expect(w.job().open).toEqual([{ ...w.job().open[0] }]);
    expect(w.job().quote).toMatchObject({ version: 3, off: 10 });
  });

  it('they accept the quote while they wait for a discount: the owner has nothing to decide, and the price stays', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.write(asks({ k: 'discount', percent: 10 }));
    const id = pending(w);
    await w.tap({ k: 'accept', version: 1 });
    expect(w.job().open).toEqual([]);
    expect(await w.engine.settle(id, { how: 'change', off: 10 })).toBe(false);
    expect(w.job().quote).toMatchObject({ version: 1, off: 0, total: 168_000 });
  });

  it('what the owner answers once, the assistant can answer next time', async () => {
    const w = await world();
    await w.write(says({ asks: [{ k: 'unknown', text: 'Do you paint murals?' }] }));
    expect(w.job().open).toMatchObject([{ kind: 'answer', question: 'Do you paint murals?' }]);
    await w.engine.settle(pending(w), { how: 'answer', text: 'Yes, from $900.', keep: true });
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('Yes, from $900.');
    expect(w.engine.state.topics.at(-1)).toMatchObject({ learned: true, answer: { en: 'Yes, from $900.' } });
  });

  it('takes the conversation, writes, and gives it back', async () => {
    const w = await quoted();
    await w.engine.takeOver(w.job().id);
    await w.write(asks({ k: 'topic', id: 'hours' }));
    expect(w.heard().at(-1)).toBe('checking');
    await w.engine.write(w.job().id, 'Hi Dana, Nora here.');
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('Hi Dana, Nora here.');
    await w.engine.giveBack(w.job().id);
    await w.engine.run();
    // The agent reads what was written meanwhile, and goes on.
    expect(w.heard().at(-1)).toBe('topic:hours');
  });

  it('a paused agent does nothing, and the others go on', async () => {
    const w = await world();
    await w.engine.setAgent('sales', false);
    await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }), ...WHO }));
    expect(w.job().quote).toBeUndefined();
    await w.write(asks({ k: 'topic', id: 'hours' }));
    expect(w.heard().at(-1)).toContain('topic:hours');
    await w.engine.setAgent('sales', true);
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('quote');
  });
});

describe('when nobody answers', () => {
  it('writes again the times that the owner said, never at night, and then ends', async () => {
    const w = await world();
    await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }), ...WHO }));
    await w.pass(12 * DAY);
    expect(w.heard()).toEqual(['hello + quote', 'nudge:quote:1', 'nudge:quote:2:last']);
    for (const bubble of w.box.phones.get('555-0142') ?? []) {
      const { h } = local(bubble.at, ZONE);
      expect(h).toBeGreaterThanOrEqual(8);
      expect(h).toBeLessThan(20);
    }
    expect(w.job().closed).toMatchObject({ as: 'no_answer' });
  });

  it('starts to count again when they write', async () => {
    const w = await world();
    await w.write(says({ want: want({ bathroom: 1 }, { ceilings: false }), ...WHO }));
    await w.pass(1.1 * DAY);
    expect(w.job().nudges).toBe(1);
    await w.write(asks({ k: 'later' }));
    expect(w.job().nudges).toBe(0);
    await w.pass(2 * DAY);
    expect(w.heard().at(-1)).toBe('later');
  });

  it('reminds the owner of what waits, two times', async () => {
    const w = await quoted();
    await w.pass(3 * DAY);
    const about = w.box.alerts.filter((alert) => alert.about === 'decision');
    expect(about.map((alert) => alert.about === 'decision' && alert.again)).toEqual([false, true, true]);
  });

  it('does not charge what nobody pays: it asks the owner', async () => {
    const w = await booked();
    const visit = w.job().visit;
    await w.until((visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.pass(20 * DAY);
    expect(w.heard().slice(-2)).toEqual(['nudge:invoice:1', 'nudge:invoice:2:last']);
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'unpaid' }]);
    expect(w.job().closed).toBeUndefined();
  });
});

describe('what a customer can ask for at any time', () => {
  it('silence', async () => {
    const w = await quoted();
    await w.write(asks({ k: 'stop' }, { k: 'accept' }));
    expect(w.heard().at(-1)).toBe('stopped');
    await w.pass(30 * DAY);
    expect(w.heard().at(-1)).toBe('stopped');
    expect(w.job().open).toEqual([]);
  });

  it('a person: the agents stop in that conversation', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.write(asks({ k: 'person', why: 'complaint' }));
    expect(w.heard().at(-1)).toBe('person:complaint');
    await w.write(asks({ k: 'topic', id: 'hours' }));
    expect(w.heard().at(-1)).toBe('person:complaint');
    await w.engine.settle(pending(w), { how: 'take' });
    expect(w.job().hold).toBe(true);
  });

  it('to be understood: the second time that the assistant does not, it calls a person', async () => {
    const w = await world();
    await w.write(says({}));
    expect(w.heard()).toEqual(['hello + unclear + ask:work']);
    await w.write(says({}));
    expect(w.heard().at(-1)).toBe('person:unclear');
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'unclear' }]);
  });

  it('to be understood with a quote in front: it says what they can do with it', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.write(says({}));
    expect(w.heard().at(-1)).toBe('unclear + go_ahead');
    // "Ok, thanks" may be a yes or only good manners: it asks.
    await w.write(asks({ k: 'thanks' }));
    expect(w.heard().at(-1)).toBe('welcome + go_ahead');
    expect(w.job().quote?.accepted).toBeUndefined();
    await w.write(asks({ k: 'accept' }));
    await w.write(asks({ k: 'thanks' }));
    expect(w.heard().at(-1)).toBe('welcome + which_day');
  });

  it('their date: when the calendar has it, and not before', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.tap({ k: 'accept', version: 1 });
    const start = w.job().slots[1]?.start ?? 0;
    w.box.off.add('calendar');
    await w.tap({ k: 'slot', start });
    await w.pass(60_000);
    await w.write(asks({ k: 'visit' }));
    expect(w.heard().filter((text) => /booked|visit/.test(text))).toEqual([]);
    expect(w.heard().at(-1)).toBe('down:calendar');
    w.box.off.delete('calendar');
    await w.engine.tryAgain('calendar');
    await w.engine.run();
    expect(w.heard().at(-1)).toBe('booked');
    await w.write(asks({ k: 'visit' }));
    expect(w.heard().at(-1)).toBe('visit');
  });

  it('how to pay: before the invoice it is a question like any other, and with it, that invoice', async () => {
    const w = await booked();
    await w.write(asks({ k: 'topic', id: 'payment' }));
    expect(w.heard().at(-1)).toBe('topic:payment');
    await w.until((w.job().visit?.slot.end ?? 0) + HOUR);
    await w.engine.settle(pending(w), { how: 'done' });
    await w.engine.run();
    await w.write(asks({ k: 'topic', id: 'payment' }, { k: 'later' }));
    expect(w.heard().at(-1)).toBe('pay + later');
    expect(w.lines().slice(-2)).toMatchObject([{ say: 'pay', number: 2001, total: 168_000 }, { say: 'later', pay: true }]);
  });

  it('another day, and the first one is free again', async () => {
    const w = await booked();
    const first = w.job().visit?.slot.start ?? 0;
    await w.write(asks({ k: 'move' }));
    expect(w.heard().slice(-2)).toEqual(['moving', 'times']);
    expect(w.box.bookings.size).toBe(0);
    const other = w.job().slots[2]?.start ?? 0;
    await w.tap({ k: 'slot', start: other });
    expect(w.job().visit?.slot.start).toBe(other);
    expect(other).not.toBe(first);
    expect(w.box.bookings.size).toBe(1);
  });

  it('a day of the calendar: that one if it is free, and the closest ones if it is not', async () => {
    const w = await quoted();
    await w.engine.settle(pending(w), { how: 'approve' });
    await w.engine.run();
    await w.tap({ k: 'accept', version: 1 });
    const zone = w.engine.state.company.timeZone;
    // A Tuesday, two weeks ahead.
    let day = dayAt(w.now, zone, 12, 0);
    while (local(day, zone).weekday !== 2) day = dayAt(day, zone, 1, 0);
    await w.write(asks({ k: 'when', from: day, exact: true }));
    expect(w.job().slots.map(({ start }) => start)).toEqual([dayAt(day, zone, 0, 8)]);
    expect(w.lines().at(-1)).toMatchObject({ say: 'times', yes: true, full: false });
    // The Sunday before it: nobody works, so the next ones are offered, and it says so.
    const sunday = dayAt(day, zone, -2, 0);
    await w.write(asks({ k: 'when', from: sunday, exact: true }));
    expect(w.job().slots[0]?.start).toBe(dayAt(sunday, zone, 1, 8));
    expect(w.job().slots.length).toBe(3);
    expect(w.lines().at(-1)).toMatchObject({ say: 'times', full: true });
    // "In the week of the 12th" is not a day: it begins to look there, without saying that something is not free.
    await w.write(asks({ k: 'when', from: sunday }));
    expect(w.lines().at(-1)).toMatchObject({ say: 'times', full: false });
  });
  it('to cancel: by themselves until the day before, and then with a person', async () => {
    const early = await booked();
    await early.write(asks({ k: 'cancel' }));
    expect(early.job().closed).toMatchObject({ as: 'cancelled' });
    expect(early.box.bookings.size).toBe(0);

    const late = await booked();
    await late.until((late.job().visit?.slot.start ?? 0) - 5 * HOUR);
    await late.write(asks({ k: 'cancel' }));
    expect(late.job().open).toMatchObject([{ kind: 'person', why: 'late_change' }]);
    expect(late.box.bookings.size).toBe(1);
  });

  it('more work after signing goes to a person, and the signed quote does not change', async () => {
    const w = await booked();
    await w.write(says({ want: want({ hallway: 1 }) }));
    expect(w.job().quote).toMatchObject({ version: 1, total: 168_000 });
    expect(w.job().open).toMatchObject([{ kind: 'person', why: 'more_work' }]);
  });

  it('a second job in the same conversation, that starts from zero', async () => {
    const w = await booked();
    await w.write(asks({ k: 'cancel' }));
    await w.write(says({ want: want({ door: 2 }) }));
    expect(w.job().closed).toBeUndefined();
    expect(w.job().quote).toMatchObject({ version: 2, total: 17_000 });
    expect(w.heard().at(-1)).toBe('quote');
  });
});
