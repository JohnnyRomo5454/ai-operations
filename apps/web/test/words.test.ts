import { afterEach, describe, expect, test, vi } from 'vitest';
import { makeReader, voice } from '@operations/assistant';
import { Engine, HOUR, next, type Lang, type Ms } from '@operations/engine';
import { MemoryStore, play, Sandbox } from '@operations/sandbox';
import { larkmere } from '../../../companies/larkmere.ts';
import { larkmereSample } from '../../../companies/larkmere.sample.ts';
import { larkmereWords } from '../../../companies/larkmere.words.ts';
import { toCsv, rowsOf } from '../src/log.tsx';
import { turnsOf } from '../src/record.ts';
import { ballName, ballOf, causeText, comingUp, customerName, dayOf, decisionShort, decisionText, deedText, since, stageName, whatIsIt, whenTo } from '../src/tell.ts';

const reader = makeReader(larkmereWords);

/** The company as somebody finds it when they open the page at that moment. */
async function openAt(until: Ms, timeZone: string): Promise<{ engine: Engine; box: Sandbox; clock: { at: Ms } }> {
  const company = { ...larkmere, timeZone };
  const clock = { at: until };
  const box = new Sandbox({ company, now: () => clock.at, read: reader });
  let ids = 0;
  const engine = await Engine.open({ company, store: new MemoryStore(), services: box.services, voice, both: true, together: 6, now: () => clock.at, id: () => `s${++ids}` });
  await play(larkmereSample(until, timeZone), { engine, clock, until, write: (phone, key, text) => box.write(phone, { key, at: clock.at, text: text.en, alt: text }) });
  return { engine, box, clock };
}

/** Every sentence of every screen about this moment. */
function everything(engine: Engine, now: Ms, zone: string, lang: Lang): string[] {
  const { state } = engine;
  const words: (string | null | undefined)[] = [];
  for (const job of state.jobs.values()) {
    const ball = ballOf(job, state, now);
    words.push(customerName(job, lang), whatIsIt(job, state, lang), stageName(job, lang), comingUp(job, state, now, zone, lang), since(job.changed, now, zone, lang));
    if (ball.with !== 'nobody') words.push(ballName(ball, state, job, zone, lang));
    for (const decision of [...job.open, ...job.settled]) { const { title, why } = decisionText(decision, job, state, lang); words.push(title, why, decisionShort(decision, job, lang)); }
    for (const { causes, deeds } of turnsOf(job)) {
      for (const cause of causes) if (cause.kind !== 'message') words.push(causeText(cause, job, lang));
      for (const { event, decision } of deeds) { const { title, why } = deedText(event, job, state, zone, lang, decision); words.push(title, why); }
    }
  }
  for (const { what, why } of rowsOf(state, zone, lang)) words.push(what, why);
  return words.filter((word): word is string => typeof word === 'string');
}
/** What a person would see as a mistake of the program. */
const BROKEN = /undefined|NaN|null|\[object|Infinity|\s{2,}|\.\.|\s[.,;:](?!\d)|\$\{|^\s|\s$|\ba las 1:|\(\)/;

afterEach(() => { vi.unstubAllGlobals(); });

describe('the customers that are there when somebody opens the demo', () => {
  const ZONES = ['America/Vancouver', 'America/New_York', 'America/Guayaquil', 'Europe/Madrid', 'Asia/Kolkata', 'Pacific/Auckland'];
  /** One moment for each hour of a week, spread over the year so that the changes of hour are in it too. */
  const moments = Array.from({ length: 56 }, (_, i) => ({ at: Date.UTC(2026, 11, 26) + i * (6.5 * 24 * HOUR + 3 * HOUR) + 20 * 60_000, zone: ZONES[i % ZONES.length] ?? 'UTC' }));

  test('at any hour of any day of the year: the same people, with something to decide, and nothing impossible', async () => {
    for (const { at, zone } of moments) {
      const { engine } = await openAt(at, zone);
      const when = `${new Date(at).toISOString()} ${zone}`;
      const jobs = [...engine.state.jobs.values()];
      expect(jobs.length, when).toBe(15);
      const kinds = jobs.flatMap(({ open }) => open.map(({ kind }) => kind)).sort();
      expect(kinds.filter((kind) => ['answer', 'person', 'price', 'quote'].includes(kind)).length, when).toBeGreaterThanOrEqual(4);
      for (const job of jobs) {
        for (const event of job.log) expect(event.at, when).toBeLessThanOrEqual(at);
        // Whoever has a day in the past has it done, or is waiting for somebody to say so.
        if (job.visit?.ref && job.visit.slot.end < at - 12 * HOUR && !job.closed) expect(job.done !== undefined || job.open.length > 0, `${when} ${job.id}`).toBe(true);
        expect('act' in next(job, engine.state, at), `${when} ${job.id} was left half way`).toBe(false);
      }
      expect(jobs.filter(({ closed }) => closed?.as === 'paid').length, when).toBeGreaterThanOrEqual(1);
      for (const lang of ['en', 'es'] as const) expect(everything(engine, at, zone, lang).filter((text) => BROKEN.test(text)), when).toEqual([]);
    }
  });

  test('two weeks later, with nobody touching anything, every sentence is still right', async () => {
    const start = Date.UTC(2027, 1, 9, 22, 20);
    const { engine, clock } = await openAt(start, 'America/Vancouver');
    for (let wake = engine.nextWake(); wake !== null && wake < start + 14 * 24 * HOUR; wake = engine.nextWake()) {
      clock.at = Math.max(clock.at, wake);
      await engine.run();
      for (const lang of ['en', 'es'] as const) expect(everything(engine, clock.at, 'America/Vancouver', lang).filter((text) => BROKEN.test(text))).toEqual([]);
    }
  });
});

describe('the log as a file', () => {
  test('a name that begins like a formula does not become one', async () => {
    const at = Date.UTC(2026, 10, 3, 18);
    const { engine } = await openAt(at, 'America/Vancouver');
    await engine.receive({ from: '555-0199', text: '=HYPERLINK("http://bad.test","free")', external: 'x1', lang: 'en' });
    await engine.receive({ from: '555-0199', text: '+1 "quoted", with a comma\nand a line', external: 'x2', lang: 'en' });
    const csv = toCsv(rowsOf(engine.state, 'America/Vancouver', 'en'), 'en');
    expect(csv).toContain('"\'=HYPERLINK(""http://bad.test"",""free"")"');
    expect(csv).toContain('"\'+1 ""quoted"", with a comma and a line"');
    expect(csv.split('\r\n')[0]).toBe('"Time","Who","Job","Customer","What","Detail"');
    expect(csv).not.toMatch(/(^|,)"[=+\-@]/m);
  });
});

describe('times', () => {
  const zone = 'America/New_York';
  const now = Date.UTC(2026, 10, 3, 15);
  test('how long ago, and when', () => {
    const when = (at: Ms, lang: Lang): string => whenTo(at, now, zone, lang).replaceAll('\u00a0', ' ');
    expect(since(now - 10_000, now, zone, 'en')).toBe('Just now');
    expect(since(now - 12 * 60_000, now, zone, 'es')).toBe('12 min');
    expect(since(now - 3 * HOUR, now, zone, 'en')).toBe('3 h');
    expect(since(now - 24 * HOUR, now, zone, 'es')).toBe('Ayer');
    // Long ago, a day without its year could be of any.
    const old = now - 400 * 24 * HOUR;
    expect(since(old, now, zone, 'en')).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
    expect(since(old, now, zone, 'es')).toMatch(/^\d{1,2} [a-z]{3} \d{4}$/);
    expect(dayOf(old, now, zone, 'es')).toMatch(/ de \d{4}$/);
    expect(dayOf(now, now, zone, 'en')).not.toMatch(/\d{4}/);
    expect(when(now + 7 * HOUR, 'en')).toBe('today at 5:00 PM');
    expect(when(now + 24 * HOUR, 'en')).toBe('tomorrow at 10:00 AM');
    expect(when(now + 72 * HOUR, 'es')).toBe('el vie 6 nov a las 10:00 a. m.');
  });
  test('in Spanish, one is singular', () => {
    expect(whenTo(now + 3.5 * HOUR, now, zone, 'es').replaceAll('\u00a0', ' ')).toBe('hoy a la 1:30 p. m.');
  });
});
