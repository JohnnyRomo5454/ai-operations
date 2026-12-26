import { describe, expect, it } from 'vitest';
import { decisionText, voice, whatIsIt } from '@operations/assistant';
import { Engine, HOUR, moment, type Job, type Lang, type Reading } from '@operations/engine';
import { MemoryStore, Sandbox } from '@operations/sandbox';
import { fernhollow } from '../../../companies/fernhollow.ts';
import { larkmere } from '../../../companies/larkmere.ts';

/** What a painter would say. If one of these comes out here, it was written in the code and not in the file of the company. */
const PAINTER = /\bpaint|\bbedroom|\bceiling|\broom\b|\bwalls?\b|\bpint(?:ar|ura|amos)|\bcuarto|\btecho|\bpared|Larkmere/i;
const says = (reading: Partial<Reading>): string => JSON.stringify({ asks: [], ...reading });
const want = (items: Record<string, number | null>, flags: Record<string, boolean> = {}, vague = false): Reading['want'] => ({ items: Object.entries(items).map(([id, qty]) => ({ id, qty })), flags, other: [], vague });

async function talk(lang: Lang): Promise<{ said: string[]; owner: string[]; job: () => Job; engine: Engine; write: (reading: Partial<Reading>) => Promise<void>; until: (at: number) => Promise<void> }> {
  const clock = { now: moment(fernhollow.timeZone, 2027, 1, 5, 10) };
  let n = 0;
  const said: string[] = [];
  const owner: string[] = [];
  // The reading is what a real model would return: this company has no rules to understand by itself.
  const box = new Sandbox({ company: fernhollow, now: () => clock.now, read: ({ fresh }) => JSON.parse(fresh.at(-1)?.text ?? '{}') as Reading });
  const engine: Engine = await Engine.open({
    company: fernhollow, store: new MemoryStore(), voice, now: () => clock.now, id: () => `f${++n}`, report: (problem) => { throw problem; },
    services: { ...box.services, messages: { send: async (message) => { said.push(message.text); return box.services.messages.send(message); } }, alerts: { tell: async (alert) => { if (alert.about === 'decision') { const { title, why } = decisionText(alert.decision, alert.job, engine.state, lang); owner.push(title, why, whatIsIt(alert.job, engine.state, lang)); } return { ref: alert.key }; } } },
  });
  const job = (): Job => [...engine.state.jobs.values()][0] ?? (() => { throw new Error('There is no job'); })();
  return {
    said, owner, job, engine,
    async write(reading) { await engine.receive({ from: '555-0142', text: says({ lang, ...reading }), external: `e${++n}`, lang }); clock.now += 2_500; await engine.run(); },
    async until(at) { for (let wake = engine.nextWake(); wake !== null && wake <= at; wake = engine.nextWake()) { clock.now = Math.max(clock.now, wake); await engine.run(); } clock.now = Math.max(clock.now, at); await engine.run(); },
  };
}

describe('another company is another file', () => {
  it.each(['en', 'es'] as const)('a whole job of windows, in %s', async (lang) => {
    const { said, owner, job, engine, write, until } = await talk(lang);
    await write({ asks: [{ k: 'hello' }] });
    await write({ want: want({}, {}, true) });
    await write({ want: want({ window: 24 }) });
    await write({ want: want({}, { inside: true, screens: true }) });
    await write({ name: 'Noel Park', address: '7 Quarry Lane' });
    // 24 × ($9 + $6 + $3.50) = $444, above the $400 of this owner.
    expect(job().quote?.total).toBe(24 * (900 + 600 + 350));
    await engine.settle(job().open[0]?.id ?? '', { how: 'approve' });
    await engine.run();
    // The discount is inside the limit of this company. The total is still above the other one, so the owner sees it again.
    await write({ asks: [{ k: 'discount', percent: 5 }] });
    expect(job().quote).toMatchObject({ off: 5, total: 42_180 });
    await engine.settle(job().open[0]?.id ?? '', { how: 'approve' });
    await engine.run();
    await write({ asks: [{ k: 'accept' }] });
    await write({ asks: [{ k: 'slot', start: job().slots[1]?.start ?? 0 }] });
    // Two topics, one of another trade, and one that is not in the list.
    await write({ asks: [{ k: 'topic', id: 'rain' }, { k: 'topic', id: 'prices' }, { k: 'not_ours' }] });
    await until((job().visit?.slot.end ?? 0) + HOUR);
    await engine.settle(job().open[0]?.id ?? '', { how: 'done' });
    await engine.run();
    await engine.pay({ external: 'p', number: job().invoice?.number ?? 0, amount: 42_180 });
    await engine.run();
    expect(job().closed?.as).toBe('paid');
    for (const text of [...said, ...owner]) expect(text).not.toMatch(PAINTER);
    expect(said).toMatchSnapshot();
    expect(owner).toMatchSnapshot();
  });

  it('works on its own days and hours', async () => {
    const { job, write } = await talk('en');
    await write({ want: want({ skylight: 2 }), name: 'Noel Park', address: '7 Quarry Lane' });
    await write({ asks: [{ k: 'accept' }] });
    for (const { start } of job().slots) {
      const local = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).format(start);
      expect(local).toMatch(/^(?:Mon|Tue|Wed|Thu|Fri).*\b0?9$/);
    }
  });

  it('is complete: each extra has its question, each question its two languages, and each price its line', () => {
    for (const { items, questions, topics } of [larkmere, fernhollow]) {
      const ids = new Set(items.map(({ id }) => id));
      expect(ids.size).toBe(items.length);
      for (const { asks = [], takes = [], extra, cents } of items) {
        for (const flag of [...asks, ...takes, ...(extra ? [extra] : [])]) expect(questions[flag]?.yes, flag).toBeDefined();
        for (const flag of [...asks, ...takes]) expect(items.some((item) => item.extra === flag), flag).toBe(true);
        expect(Number.isInteger(cents) && cents > 0).toBe(true);
      }
      expect(questions['work'] && questions['rooms']).toBeDefined();
      for (const { answer } of topics) for (const lang of ['en', 'es'] as const) for (const [, id = ''] of answer[lang].matchAll(/\{(\w+)\}/g)) expect(ids.has(id), id).toBe(true);
      for (const text of [...Object.values(questions).map(({ ask }) => ask), ...topics.map(({ answer }) => answer)]) { expect(text.en).not.toBe(''); expect(text.es).not.toBe(''); }
    }
  });
});
