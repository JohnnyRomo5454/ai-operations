import { Engine, invoicesOf, moment, type Ask, type Event, type Job, type Line, type Ms, type Options, type Reading, type Want } from '@operations/engine';
import { MemoryStore, Sandbox, type Saved } from '@operations/sandbox';
import { larkmere } from '../../../companies/larkmere.ts';

export const ZONE = larkmere.timeZone;
/** Tuesday, January 5, 2027, 10:00 in the morning. */
export const TUESDAY = moment(ZONE, 2027, 1, 5, 10);
export const PHONE = '555-0142';

export const want = (items: Record<string, number | null>, flags: Record<string, boolean> = {}, other: string[] = []): Want => ({ items: Object.entries(items).map(([id, qty]) => ({ id, qty })), flags, other: other.map((text) => ({ en: text, es: text })), vague: false });
/** The AI of these tests understands only what is written for it: the reading itself. */
export const says = (reading: Partial<Reading>): string => JSON.stringify({ asks: [], ...reading });
export const asks = (...list: Ask[]): string => says({ asks: list });

/** A store that also knows how to let a job rest, as the one of the server. */
export class LongStore extends MemoryStore {
  resting = new Map<string, { phone: string; invoices: number[] }>();
  override async load(): Promise<Event[]> { return (await super.load()).filter(({ job }) => job === null || !this.resting.has(job)); }
  async rest(jobs: readonly Job[]): Promise<void> { for (const job of jobs) this.resting.set(job.id, { phone: job.phone, invoices: invoicesOf(job) }); }
  async wake(who: { phone: string } | { invoice: number }): Promise<Event[] | null> {
    for (const [id, known] of this.resting) {
      if ('phone' in who ? known.phone !== who.phone : !known.invoices.includes(who.invoice)) continue;
      this.resting.delete(id);
      return (await super.load()).filter(({ job }) => job === id);
    }
    return null;
  }
}

export type World = {
  engine: Engine;
  box: Sandbox;
  store: LongStore;
  now: Ms;
  problems: unknown[];
  /** Writes as a customer, and lets everything happen. */
  write(text: string, from?: string): Promise<Job>;
  tap(tap: NonNullable<Parameters<Engine['receive']>[0]['tap']>, from?: string): Promise<Job>;
  /** Time goes by, and everything that had to happen in between happens at its hour. */
  pass(ms: Ms): Promise<void>;
  until(at: Ms): Promise<void>;
  job(from?: string): Job;
  /** What the customer has received, as the codes of its lines. */
  heard(from?: string): string[];
  facts(from?: string): string[];
  /** Everything that the agents said, before it had words. */
  lines(from?: string): Line[];
  /** The machine is turned off and on again. */
  restart(): Promise<void>;
};

export async function world(change: Partial<Options> = {}, start: Ms = TUESDAY, saved?: { events: Event[]; box: Saved }): Promise<World> {
  let external = 0;
  let ids = saved?.events.length ?? 0;
  const problems: unknown[] = [];
  const store = new LongStore(saved?.events);
  const w = { now: start, problems, store } as World;
  const now = (): Ms => w.now;
  const company = change.company ?? larkmere;
  w.box = new Sandbox({ company, now, read: ({ fresh }) => merge(fresh.map(({ text }) => JSON.parse(text) as Reading)) }, saved?.box);
  const options: Options = { company, store, services: w.box.services, voice: (lines) => lines.map(code).join(' + '), now, id: () => `x${++ids}`, report: (problem) => problems.push(problem), ...change };
  w.engine = await Engine.open(options);
  w.job = (from = PHONE) => [...w.engine.state.jobs.values()].find(({ phone }) => phone === from) ?? fail(`No job of ${from}`);
  w.heard = (from = PHONE) => (w.box.phones.get(from) ?? []).filter(({ mine }) => !mine).map(({ text }) => text);
  w.facts = (from = PHONE) => w.job(from).log.map(({ type }) => type);
  w.lines = (from = PHONE) => w.job(from).log.flatMap((event) => (event.type === 'said' ? event.lines : []));
  w.write = async (text, from = PHONE) => {
    await w.engine.receive({ from, text, external: `in-${++external}`, lang: 'en' });
    w.now += 1_500;
    await w.engine.run();
    return w.job(from);
  };
  w.tap = async (tap, from = PHONE) => {
    await w.engine.receive({ from, text: tap.k, external: `in-${++external}`, lang: 'en', tap });
    w.now += 1_500;
    await w.engine.run();
    return w.job(from);
  };
  w.until = async (at) => {
    for (;;) {
      await w.engine.run();
      const wake = w.engine.nextWake();
      if (wake === null || wake > at || w.engine.halted) break;
      w.now = Math.max(w.now, wake);
    }
    if (w.engine.halted) return;
    w.now = Math.max(w.now, at);
    await w.engine.run();
  };
  w.pass = (ms) => w.until(w.now + ms);
  w.restart = async () => {
    w.engine.halt();
    w.engine = await Engine.open(options);
    await w.engine.run();
  };
  return w;
}

const fail = (message: string): never => { throw new Error(message); };
const code = (line: Line): string => (line.say === 'ask' ? `ask:${line.what}${line.again ? ':again' : ''}` : line.say === 'topic' ? `topic:${line.id}` : line.say === 'nudge' ? `nudge:${line.about}:${line.n}${line.last ? ':last' : ''}` : line.say === 'person' ? `person:${line.why}` : line.say === 'service_down' ? `down:${line.service}` : line.say);
const merge = (readings: Reading[]): Reading => readings.reduce((all, one) => ({ ...all, ...one, asks: [...all.asks, ...one.asks] }), { asks: [] });

export const WHO = { name: 'Dana Whitfield', address: '48 Alder Street' };

/** Leaves a job where the owner has to look at a quote of $1,680.00. */
export async function quoted(change: Partial<Options> = {}, start?: Ms): Promise<World> {
  const w = await world(change, start);
  await w.write(says({ want: want({ bedroom: 3 }) }));
  await w.write(says({ want: want({}, { ceilings: true }) }));
  await w.write(says(WHO));
  return w;
}

export const pending = (w: World, from = PHONE): string => w.job(from).open[0]?.id ?? fail('Nothing waits for the owner');

/** The same job, with the visit in the calendar. */
export async function booked(change: Partial<Options> = {}, start?: Ms): Promise<World> {
  const w = await quoted(change, start);
  await w.engine.settle(pending(w), { how: 'approve' });
  await w.engine.run();
  await w.tap({ k: 'accept', version: 1 });
  // Not the first one: it is tomorrow, and too soon to change it without a person.
  await w.tap({ k: 'slot', start: w.job().slots[1]?.start ?? 0 });
  return w;
}
