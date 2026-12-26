import { makeReader, voice } from '@operations/assistant';
import { Engine, next, type Act, type AgentId, type Both, type Company, type Event, type Job, type Lang, type Ms, type Rules, type ServiceId, type Settlement, type State, type Tap } from '@operations/engine';
import { MemoryStore, play, Sandbox, type Bubble, type Saved } from '@operations/sandbox';
import { larkmere } from '../../../../companies/larkmere.ts';
import { larkmereSample } from '../../../../companies/larkmere.sample.ts';
import { larkmereWords } from '../../../../companies/larkmere.words.ts';
import type { Desk } from '../desk.ts';
import { Bench } from './trials.ts';

/** How long each step is seen. Fast enough not to wait, slow enough to follow it. */
const PACE: Partial<Record<Act, number>> = { read: 420, respond: 320, ask: 320, write_quote: 620, ask_quote: 380, ask_price: 380, send_quote: 420, find_times: 380, book: 420, unbook: 320, make_invoice: 380, create_invoice: 320, receipt: 420, deliver: 60 };
const TAKES: Record<ServiceId, number> = { ai: 380, messages: 160, calendar: 420, payments: 380, alerts: 180 };

const KEY = 'operations-demo-1';
type Kept = { offset: number; phones: string[]; events: Event[]; box: Saved; outbox: Outgoing[]; ids: number; begun: number };
export type Outgoing = { phone: string; key: string; at: Ms; text: string; tap?: Tap };

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const reader = makeReader(larkmereWords);

/**
 * The company of the demo, whole, inside the page: the same engine of a real one, with an outside world that is invented.
 * It is saved in this tab, so reloading the page continues where it was.
 */
export class Demo implements Desk {
  readonly company: Company;
  engine!: Engine;
  box!: Sandbox;
  store = new MemoryStore();
  /** The phones that the visitor has used. The last one is the one in their hand. */
  phones: string[] = ['555-0142'];
  /** What the visitor sent and the service of messages has not taken. */
  outbox: Outgoing[] = [];
  version = 0;
  /** Going forward in time, or many customers at once: nobody can follow each step. */
  hurry: 'no' | 'crowd' | 'jump' = 'no';
  /** The machine is off, in the test of the power cut. */
  off = false;
  bench = new Bench(this);

  #offset = 0;
  #ids = 0;
  /** How many events the history of the company had when the visitor arrived. */
  #begun = 0;
  readonly #listeners = new Set<() => void>();
  #scheduled = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #saving: ReturnType<typeof setTimeout> | undefined;

  private constructor() {
    this.company = { ...larkmere, timeZone: zoneHere() };
  }

  static async open(): Promise<Demo> {
    const demo = new Demo();
    const kept = recall();
    if (!(kept && (await demo.#restore(kept)))) await demo.#begin();
    addEventListener('pagehide', () => demo.#save());
    demo.#go();
    return demo;
  }

  /* ---------- the desk ---------- */

  get state(): State { return this.engine.state; }
  get busy(): ReadonlyMap<string, { act: Act; by: AgentId }> { return this.engine.busy; }
  get zone(): string { return this.company.timeZone; }
  /** Something has happened since the page was opened. */
  get touched(): boolean { return this.store.events.length !== this.#begun; }
  now = (): Ms => Date.now() + this.#offset;
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  settle = (id: string, settlement: Settlement): Promise<boolean> => this.#do(() => this.engine.settle(id, settlement));
  takeOver = (job: string): Promise<boolean> => this.#do(() => this.engine.takeOver(job));
  giveBack = (job: string): Promise<boolean> => this.#do(() => this.engine.giveBack(job));
  close = (job: string): Promise<boolean> => this.#do(() => this.engine.close(job));
  write = (job: string, text: string): Promise<boolean> => this.#do(() => this.engine.write(job, text));
  markPaid = (job: string): Promise<boolean> => this.#do(() => {
    const invoice = this.state.jobs.get(job)?.invoice;
    return invoice ? this.engine.pay({ external: `owner-${invoice.number}`, number: invoice.number, amount: invoice.total, by: 'owner' }) : Promise.resolve(false);
  });
  setAgent = (agent: AgentId, on: boolean): Promise<boolean> => this.#do(() => this.engine.setAgent(agent, on));
  setRule = (rule: keyof Rules, to: number): Promise<boolean> => this.#do(() => this.engine.setRule(rule, to));
  forget = (topic: string): Promise<boolean> => this.#do(() => this.engine.forget(topic));
  tryAgain = async (service: ServiceId): Promise<void> => { await this.engine.tryAgain(service); };

  /* ---------- the customer ---------- */

  get phone(): string { return this.phones.at(-1) ?? ''; }
  thread(phone = this.phone): Bubble[] { return this.box.phones.get(phone) ?? []; }
  jobOf(phone = this.phone): Job | undefined {
    for (const job of this.state.jobs.values()) if (job.phone === phone) return job;
    return undefined;
  }

  /** A message from a phone. With the service of messages cut, it stays in the phone and leaves when it is back. */
  async say(text: string, { phone = this.phone, lang, tap, key = this.#id(), alt }: { phone?: string; lang: Lang; tap?: Tap; key?: string; alt?: Both }): Promise<void> {
    if (this.box.off.has('messages')) {
      this.outbox = [...this.outbox, { phone, key, at: this.now(), text, tap }];
      this.changed();
      return;
    }
    this.box.write(phone, { key, at: this.now(), text, alt });
    await this.#do(() => this.engine.receive({ from: phone, text, external: key, lang, tap, alt }));
  }
  /** The company of phones delivers again something that already arrived. */
  async again(key: string, text: string, phone: string, lang: Lang): Promise<void> {
    await this.#do(() => this.engine.receive({ from: phone, text, external: key, lang }));
  }
  pay = async (number: number, amount: number): Promise<void> => { await this.#do(() => this.engine.pay({ external: this.#id(), number, amount })); };
  newCustomer(): void {
    const last = Number(this.phone.slice(-4));
    this.phones = [...this.phones, `555-0${last + 1}`];
    this.changed();
  }

  /* ---------- the outside world ---------- */

  cut(service: ServiceId): void {
    this.box.off.add(service);
    this.changed();
  }
  async mend(service: ServiceId): Promise<void> {
    this.box.off.delete(service);
    this.changed();
    await this.engine.tryAgain(service);
    if (service !== 'messages') return;
    const waiting = this.outbox;
    this.outbox = [];
    for (const { phone, text, tap, key } of waiting) await this.say(text, { phone, tap, key, lang: this.jobOf(phone)?.lang ?? 'en' });
  }

  /** The next moment when something will happen: in this job, or in any. */
  nextMoment(job?: string): Ms | null {
    return this.engine.nextWake(job);
  }

  /** Goes to a moment. Everything that had to happen before happens at its hour, and in its order. */
  async jump(to: Ms): Promise<void> {
    if (this.hurry !== 'no' || this.off) return;
    this.hurry = 'jump';
    clearTimeout(this.#timer);
    try {
      await this.engine.run();
      for (let wake = this.engine.nextWake(); wake !== null && wake <= to; wake = this.engine.nextWake()) {
        if (wake > this.now()) this.#offset += wake - this.now();
        await this.engine.run();
        this.changed();
        await wait(30);
      }
      if (to > this.now()) this.#offset += to - this.now();
      await this.engine.run();
    } finally {
      this.hurry = 'no';
      this.changed();
      this.#go();
    }
  }

  /** Turns the machine off as a power cut would, and on again after a moment. */
  async powerCut(seconds = 1.6): Promise<void> {
    this.engine.halt();
    this.off = true;
    this.changed();
    await wait(seconds * 1_000);
    this.engine = await this.#engine();
    this.off = false;
    this.changed();
    this.#go();
  }

  async restart(): Promise<void> {
    this.bench.stop();
    this.bench = new Bench(this);
    this.engine.halt();
    clearTimeout(this.#timer);
    forget();
    this.store = new MemoryStore();
    this.phones = ['555-0142'];
    this.outbox = [];
    this.#offset = 0;
    this.hurry = 'no';
    this.off = false;
    await this.#begin();
    this.changed();
    this.#go();
  }

  /** Tells the screens that there is something new, at most once for each time that they can draw. */
  changed(): void {
    if (this.#scheduled) return;
    this.#scheduled = true;
    setTimeout(() => {
      this.#scheduled = false;
      this.version += 1;
      for (const listener of this.#listeners) listener();
    }, this.hurry === 'crowd' ? 90 : 12);
    clearTimeout(this.#saving);
    this.#saving = setTimeout(() => this.#save(), 400);
  }

  /* ---------- inside ---------- */

  #id = (): string => `v${Date.now().toString(36)}-${++this.#ids}`;

  async #do<T>(work: () => Promise<T>): Promise<T> {
    const result = await work();
    this.#go();
    return result;
  }

  /** Lets the agents work, and comes back when there is something else to do. */
  #go(): void {
    clearTimeout(this.#timer);
    if (this.hurry === 'jump' || this.off) return;
    void this.engine.run().then(() => {
      clearTimeout(this.#timer);
      const wake = this.engine.nextWake();
      if (wake !== null && !this.engine.halted) this.#timer = setTimeout(() => this.#go(), Math.min(60_000, Math.max(20, wake - this.now())));
    });
  }

  async #engine(clock?: { at: Ms }): Promise<Engine> {
    const engine = await Engine.open({
      company: this.company, store: this.store, services: this.box.services, voice, both: true, together: 6,
      now: clock ? () => clock.at : this.now,
      id: this.#id,
      pace: clock ? undefined : ({ act }) => (this.hurry === 'no' ? wait(PACE[act] ?? 300) : this.hurry === 'crowd' ? wait(60) : Promise.resolve()),
    });
    engine.subscribe(() => this.changed());
    return engine;
  }

  #sandbox(clock?: { at: Ms }, saved?: Saved): Sandbox {
    return new Sandbox({
      company: this.company, now: clock ? () => clock.at : this.now, read: reader,
      sleep: clock ? undefined : (service) => (this.hurry === 'jump' ? Promise.resolve() : wait(TAKES[service] * (this.hurry === 'crowd' ? 0.4 : 1))),
    }, saved);
  }

  /** The history of the company, lived in a moment with the clock back in time. */
  async #begin(): Promise<void> {
    const until = Date.now();
    const clock = { at: until };
    this.box = this.#sandbox(clock);
    const past = await this.#engine(clock);
    await play(larkmereSample(until, this.company.timeZone), { engine: past, clock, until, write: (phone, key, text) => this.box.write(phone, { key, at: clock.at, text: text.en, alt: text }) });
    past.halt();
    this.box = this.#sandbox(undefined, this.box.save());
    this.engine = await this.#engine();
    this.#begun = this.store.events.length;
  }

  async #restore({ offset, phones, events, box, outbox, ids, begun }: Kept): Promise<boolean> {
    try {
      this.#offset = offset;
      this.phones = phones;
      this.outbox = outbox;
      this.#ids = ids;
      this.#begun = begun;
      this.store = new MemoryStore(events);
      this.box = this.#sandbox(undefined, box);
      this.engine = await this.#engine();
      // Something written by another version of the page could be unreadable: then it starts again.
      for (const job of this.engine.state.jobs.values()) next(job, this.engine.state, this.now());
      return this.engine.state.jobs.size > 0;
    } catch {
      forget();
      this.store = new MemoryStore();
      this.phones = ['555-0142'];
      this.outbox = [];
      this.#offset = 0;
      return false;
    }
  }

  #save(): void {
    if (this.hurry !== 'no') return;
    try {
      const kept: Kept = { offset: this.#offset, phones: this.phones, events: this.store.events, box: this.box.save(), outbox: this.outbox, ids: this.#ids, begun: this.#begun };
      sessionStorage.setItem(KEY, JSON.stringify(kept));
    } catch {
      // Without room, or with the storage closed, the demo works the same: it only forgets when the page closes.
      forget();
    }
  }
}

function recall(): Kept | null {
  try {
    const text = sessionStorage.getItem(KEY);
    return text ? (JSON.parse(text) as Kept) : null;
  } catch {
    return null;
  }
}
function forget(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // There was nothing to forget.
  }
}
function zoneHere(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || larkmere.timeZone;
  } catch {
    return larkmere.timeZone;
  }
}
