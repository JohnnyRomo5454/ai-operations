import { describe, expect, it } from 'vitest';
import { moment } from '@operations/engine';
import { larkmere } from '../../../companies/larkmere.ts';
import { enter, listen, open, OWNER, PHONE, type Opened } from './around.ts';

const at = (d: number, h: number, mi = 0): number => moment(larkmere.timeZone, 2027, 1, d, h, mi);
const only = <T>(list: readonly T[]): T => { const [one] = list; if (list.length !== 1 || one === undefined) throw new Error(`There are ${list.length}`); return one; };
const until = async (true_: () => boolean): Promise<void> => { for (let tries = 0; tries < 400; tries++) { if (true_()) return; await new Promise((resolve) => setTimeout(resolve, 10)); } throw new Error('It never happened'); };
const job = (office: Opened) => only([...office.engine.state.jobs.values()].filter(({ phone }) => phone === PHONE));
/** The page that the last message with a link takes to, here instead of in its public address. */
const page = (office: Opened): string => `${office.base}${/https:\/\/office\.test(\/c\/[\w-]+)/.exec(office.outside.texts().findLast((text) => text.includes('/c/')) ?? '')?.[1] ?? '/none'}`;
const touch = async (url: string, text: string): Promise<string> => {
  const html = await (await fetch(url)).text();
  const form = html.split('<form').find((part) => part.includes(text)) ?? '';
  const value = (name: string): string => new RegExp(`name="${name}" value="([^"]*)"`).exec(form)?.[1] ?? '';
  const answer = await fetch(url, { method: 'POST', body: new URLSearchParams({ k: value('k'), v: value('v') }), redirect: 'manual' });
  expect(answer.status).toBe(303);
  return (await fetch(url)).text();
};

describe('a whole job, through the doors of the server', () => {
  it('goes from the first message to the payment, and the owner decides twice from the phone', async () => {
    const office = await open();
    const { outside, engine } = office;
    const { cookie } = await enter(office.base);
    const screen = await listen(office.base, cookie);

    // The customer writes. What is missing is asked.
    expect((await office.hears('Hi! Can you paint 3 bedrooms, ceilings too?', 'm-1')).status).toBe(202);
    expect(outside.texts().at(-1)).toMatch(/name|address/i);
    await office.hears('Dana Whitfield, 48 Alder Street', 'm-2');

    // $1,680 is above the limit of $1,000: it waits, and the owner gets it with two buttons.
    expect(job(office).quote).toMatchObject({ total: 168_000 });
    expect(job(office).quote?.sent).toBeUndefined();
    const alert = only(outside.alerts());
    expect(alert.text).toContain('Dana Whitfield');
    expect(alert.text).toContain('$420');
    expect(alert.buttons.map(({ text }) => text)).toEqual(['Approve and send', 'Reject', 'Open']);
    expect(alert.buttons.at(-1)?.url).toBe(`https://office.test/#en/job/${job(office).id}`);
    for (const { callback_data } of alert.buttons) expect(Buffer.byteLength(callback_data ?? '')).toBeLessThanOrEqual(64);
    outside.press(alert.buttons[0]?.callback_data ?? '');
    await until(() => job(office).quote?.sent !== undefined);
    await office.quiet();
    expect(outside.telegram.map(({ method }) => method)).toEqual(['sendMessage', 'answerCallbackQuery', 'editMessageText']);
    expect(outside.telegram[2]?.body).toMatchObject({ chat_id: OWNER, text: expect.stringContaining('Approved') as string });

    // The customer opens their page, accepts there, and chooses a day.
    const url = page(office);
    expect(await (await fetch(url)).text()).toContain('$1,680');
    const days = await touch(url, 'Accept the quote');
    expect(days).toContain('Which day works for you?');
    await office.quiet();
    const second = job(office).slots[1]?.start ?? 0;
    expect(await touch(url, 'January 7')).toContain('Booked');
    await office.quiet();
    expect(job(office).visit).toMatchObject({ slot: { start: second }, ref: 'CAL-1' });
    expect(second).toBe(at(7, 8));

    // The day before, a reminder. When the work ends, the owner is asked, and with one touch the invoice leaves.
    await office.until(at(6, 12));
    expect(outside.texts().at(-1)).toMatch(/tomorrow/i);
    expect(job(office).visit?.slot.end).toBe(at(8, 17));
    await office.until(at(8, 18));
    const done = outside.alerts().findLast(({ buttons }) => buttons.length > 0);
    expect(done?.buttons.map(({ text }) => text)).toEqual(['Yes, send the invoice', 'Not yet', 'Open']);
    outside.press(done?.buttons[0]?.callback_data ?? '');
    await until(() => job(office).invoice?.ref !== undefined);
    await office.quiet();
    const invoice = job(office).invoice;
    expect(await (await fetch(url)).text()).toContain(`#${invoice?.number}`);

    // The bank says that it was paid. It says it twice, and it counts once.
    expect(await (await office.hook('payments', { id: 'pay-1', number: invoice?.number, amount: 168_000 })).json()).toEqual({ changed: true });
    await office.quiet();
    expect((await office.hook('payments', { id: 'pay-1', number: invoice?.number, amount: 168_000 })).status).toBe(202);
    await office.quiet();
    expect(job(office).closed?.as).toBe('paid');
    expect(job(office).log.filter(({ type }) => type === 'paid')).toHaveLength(1);
    expect(outside.texts().at(-1)).toMatch(/thank you/i);
    expect(await (await fetch(url)).text()).toContain('Paid. Thank you!');

    // Every message left once and signed, and the screens built exactly the same state, without asking for it.
    expect(outside.calls.every(({ signed }) => signed)).toBe(true);
    expect(outside.calls).toHaveLength(outside.delivered.size);
    await screen.until(engine.state.seq);
    expect(screen.numbers).toEqual(engine.state.log.length > 0 ? [...Array(engine.state.seq).keys()].map((n) => n + 1) : []);
    expect(screen.state.jobs.get(job(office).id)).toEqual(job(office));
    expect(screen.state.rules).toEqual(engine.state.rules);
  });

  it('continues where it was after closing the server, with the same page for the customer', async () => {
    const before = await open();
    await before.hears('Can you paint 1 bedroom? No ceilings. Dana Whitfield, 48 Alder Street', 'm-1');
    const { pathname } = new URL(page(before));
    const { outside, clock, data } = before;
    const known = structuredClone(before.engine.state);
    await before.close();

    const after = await open({ outside, clock, data });
    expect(after.engine.state).toEqual(known);
    expect(await touch(`${after.base}${pathname}`, 'Accept the quote')).toContain('Which day works for you?');
    // The same message again, now to a server that has just been born: it is still the same message.
    expect(await (await after.hook('messages', { from: PHONE, text: 'Can you paint 1 bedroom?', id: 'm-1' })).json()).toMatchObject({ again: true });
    await after.quiet();
    expect(after.engine.state.jobs.size).toBe(1);
    expect(outside.calls).toHaveLength(outside.delivered.size);
  });

  it('does not let two servers work with the same database', async () => {
    const { data } = await open();
    await expect(open({ data })).rejects.toThrow(/locked/);
  });
});
