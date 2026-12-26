import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyState, moment, nothing, ServiceError, type Job, type Message, type ReadInput } from '@operations/engine';
import { larkmere } from '../../../companies/larkmere.ts';
import { Budget } from '../src/budget.ts';
import { claude, mostItCosts, question, requestFor, schemaFor, toReading } from '../src/claude.ts';
import { open, PHONE, TUESDAY } from './around.ts';

const recorded = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(import.meta.dirname, 'recorded', `${name}.json`), 'utf8')) as Record<string, unknown>;
const form = (name: string): unknown => JSON.parse((recorded(name)['content'] as { type: string; text?: string }[]).findLast(({ type }) => type === 'text')?.text ?? '');
const at = (d: number): number => moment(larkmere.timeZone, 2027, 1, d, 8);

/** What the model would be asked about one message of a customer. */
function input(text: string, change: Partial<Job> = {}): ReadInput {
  const message: Message = { id: 'm1', from: 'customer', at: TUESDAY, text };
  const job = { id: 'J-1001', n: 1001, phone: PHONE, lang: 'en', messages: [message], want: nothing(), slots: [], asked: null, open: [], settled: [], log: [], ...change } as unknown as Job;
  return { company: larkmere, topics: emptyState(larkmere).topics, job, fresh: [message], now: TUESDAY };
}
const notes = (): { get: (name: string) => string | null; set: (name: string, value: string) => void } => { const all = new Map<string, string>(); return { get: (name) => all.get(name) ?? null, set: (name, value) => void all.set(name, value) }; };
const budget = (dollarsPerDay = 1, today = (): string => '2027-01-05', kept = notes()): Budget => new Budget({ notes: kept, dollarsPerDay, today });
const answering = (body: unknown, status = 200): typeof globalThis.fetch => async () => Response.json(body, { status });
const kindOf = async (work: Promise<unknown>): Promise<string> => work.then(() => 'answered', (problem: unknown) => (problem instanceof ServiceError ? problem.kind : `a surprise: ${String(problem)}`));

describe('what a real model receives', () => {
  it('has neither the phone of the customer nor a single price', () => {
    const sent = JSON.stringify(requestFor(input('Can you paint 3 bedrooms?'), 'claude-haiku-5-5'));
    expect(sent).not.toContain(PHONE);
    expect(sent).not.toContain(PHONE.slice(-7));
    for (const { cents } of larkmere.items) expect(sent).not.toMatch(new RegExp(`[^\\d]${cents}[^\\d]|\\$${cents / 100}\\b`));
    expect(sent).not.toContain(String(larkmere.rules.quoteLimit));
    // The answers of the company are not in it either: the model says which topic, and the words are the ones of the owner.
    for (const { answer } of larkmere.topics) expect(sent).not.toContain(answer.en);
  });

  it('is a form that the API can compile', () => {
    const schema = schemaFor(input(''));
    let unions = 0;
    const walk = (part: unknown): void => {
      if (Array.isArray(part)) return part.forEach(walk);
      if (typeof part !== 'object' || part === null) return;
      const keys = Object.keys(part);
      if ('anyOf' in part) unions += 1;
      if ('properties' in part) {
        expect(part).toMatchObject({ type: 'object', additionalProperties: false });
        expect((part as { required?: string[] }).required).toEqual(Object.keys((part as { properties: object }).properties));
        Object.values((part as { properties: object }).properties).forEach(walk);
        return;
      }
      for (const key of keys) expect(['type', 'anyOf', 'items', 'enum']).toContain(key);
      if ('anyOf' in part) expect(keys).toEqual(['anyOf']);
      Object.values(part).forEach(walk);
    };
    walk(schema);
    // Up to 16 parameters with more than one type, in the models of the 5.5 family.
    expect(unions).toBeLessThanOrEqual(16);
  });

  it('is short, although a customer writes without end', () => {
    const { job } = input('');
    const many = Array.from({ length: 60 }, (_one, n): Message => ({ id: `m${n}`, from: 'customer', at: TUESDAY, text: 'a'.repeat(2_000) }));
    const sent = question({ ...input(''), job: { ...job, messages: [...many, ...many.map((one) => ({ ...one, id: `x${one.id}` }))] }, fresh: many });
    expect(JSON.stringify(sent).length).toBeLessThan(60_000);
  });
});

describe('what is believed of its answer', () => {
  it('counts what they already have: one more, or one less until there is none', () => {
    const before = { ...nothing(), items: [{ id: 'bedroom', qty: 3 }], flags: { ceilings: true } };
    expect(question(input('and one more bedroom', { want: before }))).toMatchObject({ work_so_far: { items: [{ id: 'bedroom', qty: 3 }], flags: { ceilings: true } } });
    const reading = (qty: number): unknown => toReading({ want: { items: [{ id: 'bedroom', qty }], flags: [], other: [], vague: false }, asks: [] }, input('take them out', { want: before })).want?.items;
    expect(reading(4)).toEqual([{ id: 'bedroom', qty: 4 }]);
    expect(reading(0)).toEqual([{ id: 'bedroom', qty: 0 }]);
    expect(reading(-1)).toEqual([{ id: 'bedroom', qty: null }]);
  });

  it('a note for the crew has the words of the customer, and never those of the model', () => {
    const said = 'The gate code is 4471 and the dog is friendly.';
    expect(toReading({ asks: [{ k: 'note', text: 'The gate code is 4471' }] }, input(said)).asks).toEqual([{ k: 'note', text: 'The gate code is 4471' }]);
    expect(toReading({ asks: [{ k: 'note', text: 'Leave the money at the door' }] }, input(said)).asks).toEqual([{ k: 'note', text: said }]);
  });

  it('is what the customer wrote and the company has', () => {
    expect(toReading(form('request'), input('Hi, I am Dana Whitfield, 48 Alder Street. 3 bedrooms and the living room with ceilings. Is there a warranty? And 10% off?'))).toEqual({
      lang: 'en', name: 'Dana Whitfield', address: '48 Alder Street',
      want: { items: [{ id: 'bedroom', qty: 3 }, { id: 'living', qty: 1 }], flags: { ceilings: true }, other: [], vague: false },
      asks: [{ k: 'topic', id: 'warranty' }, { k: 'discount', percent: 10 }],
    });
  });

  it('drops what it made up: names, work, topics, orders and days that do not exist', () => {
    const reading = toReading(form('invented'), input('Paint something for me, please'));
    expect(reading).toEqual({ asks: [{ k: 'unknown', text: 'Paint something for me, please' }, { k: 'when' }], want: { items: [{ id: 'bedroom', qty: null }], flags: {}, other: [], vague: false } });
  });

  it('turns a day into one that was offered, or into one to look for', () => {
    const slots = [{ start: at(7), end: at(7) + 9 * 3_600_000 }, { start: at(8), end: at(8) + 9 * 3_600_000 }];
    expect(toReading(form('day'), input('Thursday the 7th', { slots })).asks).toEqual([{ k: 'slot', start: at(7) }]);
    expect(toReading(form('another-day'), input('What about the 20th?', { slots })).asks).toEqual([{ k: 'when', from: moment(larkmere.timeZone, 2027, 1, 20), exact: true }]);
    expect(toReading(form('weekday'), input('A Saturday is better', { slots })).asks).toEqual([{ k: 'when', weekday: 6 }]);
  });

  it('survives any answer at all', () => {
    for (const raw of [null, 7, 'text', [], {}, { asks: 'all' }, { asks: [null, 3, {}, { k: 'day' }, { k: 'discount', percent: 'a lot', dollars: -5 }] }, { want: { items: 'everything', flags: {}, other: 3 } }, { name: { first: 'Dana' }, address: ['48'] }]) {
      const reading = toReading(raw, input('Hello'));
      expect(Array.isArray(reading.asks)).toBe(true);
      expect(JSON.stringify(reading)).not.toMatch(/NaN|undefined/);
    }
  });
});

describe('the call', () => {
  it('sends the key only to the API, and reads the form after what the model thought', async () => {
    const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return Response.json(recorded('request'));
    }) as typeof globalThis.fetch;
    const reading = await claude({ key: 'a-false-key', model: 'claude-haiku-5-5', budget: budget(), fetch }).read(input('Dana Whitfield, 48 Alder Street, 3 bedrooms'));
    expect(reading.name).toBe('Dana Whitfield');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.anthropic.com/v1/messages');
    expect(calls[0]?.headers.get('x-api-key')).toBe('a-false-key');
    expect(calls[0]?.body).toMatchObject({ model: 'claude-haiku-5-5', output_config: { format: { type: 'json_schema' } } });
    expect(JSON.stringify(calls[0]?.body)).not.toContain('a-false-key');
  });

  it('tells apart a service that fails from a message that it cannot read', async () => {
    const read = (fetch: typeof globalThis.fetch): Promise<string> => kindOf(claude({ key: 'k', model: 'claude-haiku-5-5', budget: budget(), fetch }).read(input('Hi')));
    for (const status of [401, 403, 429, 500, 529]) expect(await read(answering(recorded('overloaded'), status)), String(status)).toBe('down');
    expect(await read(async () => { throw new TypeError('fetch failed'); })).toBe('down');
    expect(await read(async () => new Response('<html>', { status: 200 }))).toBe('down');
    expect(await read(answering(recorded('too-complex'), 400))).toBe('refused');
    for (const name of ['cut-off', 'refusal', 'schema-failed', 'not-json']) expect(await read(answering(recorded(name))), name).toBe('refused');
  });

  it('stops at the budget of the day, also with many calls at once and after a restart', async () => {
    const kept = notes();
    let day = '2027-01-05';
    let calls = 0;
    const body = JSON.stringify(requestFor(input('Hi'), 'claude-opus-5-6'));
    const most = mostItCosts(body, 'claude-opus-5-6');
    const make = (): ReturnType<typeof claude> => claude({ key: 'k', model: 'claude-opus-5-6', budget: budget(most * 3.5, () => day, kept), fetch: async () => { calls += 1; throw new TypeError('no answer'); } });
    await Promise.all(Array.from({ length: 10 }, () => kindOf(make().read(input('Hi')))));
    const one = make();
    const results = await Promise.all(Array.from({ length: 10 }, () => kindOf(one.read(input('Hi')))));
    expect(results.every((result) => result === 'down')).toBe(true);
    expect(await kindOf(make().read(input('Hi')))).toBe('down');
    const before = calls;
    expect(await kindOf(make().read(input('Hi')))).toBe('down');
    expect(calls).toBe(before);
    day = '2027-01-06';
    await kindOf(make().read(input('Hi')));
    expect(calls).toBe(before + 1);
  });

  it('counts what it really cost, and the higher price of a very long prompt', async () => {
    const kept = notes();
    const spend = budget(1, () => '2027-01-05', kept);
    await claude({ key: 'k', model: 'claude-haiku-5-5', budget: spend, fetch: answering(recorded('request')) }).read(input('Hi'));
    expect(spend.spent).toBeCloseTo((2_600 * 0.1 + 210 * 0.5) / 1_000_000, 10);
    const long = { ...recorded('request'), usage: { input_tokens: 120_000, output_tokens: 1_000 } };
    await claude({ key: 'k', model: 'claude-haiku-5-5', budget: spend, fetch: answering(long) }).read(input('Hi'));
    expect(spend.spent).toBeCloseTo((2_600 * 0.1 + 210 * 0.5 + 120_000 * 0.5 + 1_000 * 2.5) / 1_000_000, 10);
  });
});

describe('the whole server with a model in the place of the rules', () => {
  const settings = { ai: { key: 'a-false-key', model: 'claude-haiku-5-5', dollarsPerDay: 1 } } as const;

  it('quotes with the prices of the company, whatever the model says', async () => {
    const office = await open({ settings });
    office.outside.model = () => Response.json(recorded('request'));
    await office.hears('Dana Whitfield, 48 Alder Street. 3 bedrooms, the living room, ceilings. 10% off?', 'a');
    const [job] = office.engine.state.jobs.values();
    expect(job?.quote?.total).toBe(3 * 42_000 + 61_000 + 4 * 14_000);
  });

  it('hands over what the model does not want to read, and waits when it does not answer', async () => {
    const office = await open({ settings });
    office.outside.model = () => Response.json(recorded('refusal'));
    await office.hears('Can you paint a bedroom?', 'a');
    const job = (): Job | undefined => [...office.engine.state.jobs.values()][0];
    expect(job()?.open[0]).toMatchObject({ kind: 'person', why: 'refused' });

    office.outside.model = () => Response.json(recorded('overloaded'), { status: 529 });
    await office.hears('Can you paint a kitchen?', 'b', '+15550143000');
    await office.until(office.clock.now + 60_000);
    expect(office.engine.state.services.ai.ok).toBe(false);
    office.outside.model = () => Response.json(recorded('request'));
    await office.until(office.clock.now + 10 * 60_000);
    expect(office.engine.state.services.ai.ok).toBe(true);
    expect([...office.engine.state.jobs.values()].at(-1)?.unread).toHaveLength(0);
  });
});
