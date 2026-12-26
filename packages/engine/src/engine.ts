import { afterSettling, choicesOf, respond, settleReading, writeQuote, type Asked } from './respond.ts';
import { atRest, next, question, type Step } from './next.ts';
import { AGENTS, awake, hours, PROBE, REMINDERS, RETRY, type Act } from './rules.ts';
import { ServiceError, type Alert, type Services, type Store, type Summary } from './services.ts';
import { apply, emptyState } from './state.ts';
import { workDays } from './trade.ts';
import { dayAt, daysBetween, local } from './zone.ts';
import type { AgentId, Ask, Both, Card, Cents, Closed, Company, Decision, Event, Fact, Job, Lang, Line, Message, Ms, Rules, ServiceId, Settlement, State, Tap, Topic, Who } from './types.ts';

/** Puts words to what has to be said. */
export type Voice = (lines: readonly Line[], about: { job: Job; company: Company; topics: readonly Topic[]; now: Ms }) => string;

export type Options = {
  company: Company;
  store: Store;
  services: Services;
  voice: Voice;
  now: () => Ms;
  id: () => string;
  /** How many jobs move at the same time. Inside one job there is always one step at a time. */
  together?: number;
  /** How long a service may take. After this, it did not answer. */
  patience?: Ms;
  /** Writes every message in both languages: the sample data can be read in the one of whoever looks. */
  both?: boolean;
  /** A pause before each step, so that a person can follow it with their eyes. */
  pace?: (step: { act: Act; by: AgentId }, job: Job) => Promise<void>;
  /** Failures that nobody expected. */
  report?: (problem: unknown) => void;
};

type Draft = { job: string | null; by: Who; fact: Fact };
type Doing = Extract<Step, { act: Act }>;
type Due = { key: string; job?: Job; decision?: Decision; again?: boolean; service?: ServiceId; day?: Ms };

/** The name of the company among the jobs that have something to look at. */
const COMPANY = '*';

/** The engine was stopped: what it was doing is left where it was. */
export class Halted extends Error {
  override name = 'Halted';
}

/**
 * Moves every job until it has to wait. It keeps nothing for itself: all it knows is in the events, and two rules make that
 * nothing is lost or done twice.
 *
 * 1. What is going to be done is written before doing it, with a name that does not change.
 * 2. A service that hears the same name again does not do the thing again.
 */
export class Engine {
  readonly state: State;
  /** Goes up with every change: the screens look at it to know that there is something new. */
  version = 0;
  /** What each agent is doing at this moment, by job. */
  readonly busy = new Map<string, Doing>();

  readonly #options: Options;
  readonly #listeners = new Set<(events: readonly Event[]) => void>();
  readonly #dirty = new Set<string>();
  readonly #wake = new Map<string, Ms>();
  readonly #telling = new Set<string>();
  readonly #probing = new Set<ServiceId>();
  readonly #phones = new Map<string, string>();
  readonly #invoices = new Map<number, string>();
  readonly #stuck = new Map<string, number>();
  #writing: Promise<unknown> = Promise.resolve();
  #running: Promise<void> | undefined;
  #halted = false;

  private constructor(options: Options) {
    this.#options = options;
    this.state = emptyState(options.company);
  }

  /** Reads what happened and continues from there. */
  static async open(options: Options): Promise<Engine> {
    const engine = new Engine(options);
    for (const event of await options.store.load()) engine.#take(event);
    return engine;
  }

  /* ---------- what comes from outside ---------- */

  /** A message of a customer. `external` is the name that the service gave to it: the same one is never read twice. */
  async receive(message: { from: string; text: string; external: string; lang: Lang; alt?: Partial<Both>; tap?: Tap }): Promise<{ job: string; again: boolean } | null> {
    const text = message.text.replace(/\p{Cc}+/gu, ' ').trim().slice(0, 2_000);
    if (!text) return null;
    let result: { job: string; again: boolean } | null = null;
    await this.#commit(() => {
      const known = this.state.jobs.get(this.#phones.get(message.from) ?? '');
      if (known && this.state.seen.has(message.external)) {
        result = { job: known.id, again: true };
        return [{ job: known.id, by: 'system', fact: { type: 'heard_again', external: message.external } }];
      }
      const heard: Fact = { type: 'heard', id: this.#options.id(), external: message.external, text, alt: message.alt, tap: message.tap };
      if (known) {
        result = { job: known.id, again: false };
        return [{ job: known.id, by: 'customer', fact: heard }];
      }
      const n = this.state.nextJob;
      const id = `J-${n}`;
      result = { job: id, again: false };
      return [{ job: id, by: 'customer', fact: { type: 'opened', n, phone: message.from, lang: message.lang } }, { job: id, by: 'customer', fact: heard }];
    }, () => (this.#phones.has(message.from) ? undefined : this.#wakeUp({ phone: message.from })));
    return result;
  }

  /** A payment that the bank confirmed, or that the owner saw arrive. */
  async pay(payment: { external: string; number: number; amount: Cents; by?: 'customer' | 'owner' }): Promise<boolean> {
    return this.#commit(() => {
      const job = this.state.jobs.get(this.#invoices.get(payment.number) ?? '');
      if (!job) return [];
      const { external, number, amount, by = 'customer' } = payment;
      // The owner saw the money and marked it by hand, and now the bank tells the same thing.
      const byHand = job.log.some((event) => event.type === 'paid' && event.by === 'owner' && event.external === `owner-${number}` && event.amount === amount);
      if (this.state.seen.has(external) || byHand) return [{ job: job.id, by: 'system', fact: { type: 'paid_again', external } }];
      const twice = job.paid !== undefined || job.invoice?.number !== number;
      if (!twice && amount === job.invoice?.total) return [{ job: job.id, by, fact: { type: 'paid', external, amount } }, ...(job.closed ? [{ job: job.id, by: 'system', fact: { type: 'reopened' } } satisfies Draft] : [])];
      // It is money of somebody, and no agent decides what to do with it.
      return [
        { job: job.id, by, fact: { type: 'odd_payment', external, number, amount } },
        ...(job.closed ? [{ job: job.id, by: 'system', fact: { type: 'reopened', aside: true } } satisfies Draft] : []),
        this.#ask(job.id, { kind: 'person', by: 'billing', why: twice ? 'twice' : 'amount', amount }),
      ];
    }, () => (this.#invoices.has(payment.number) ? undefined : this.#wakeUp({ invoice: payment.number })));
  }

  /**
   * The service took a message, and later says that it never arrived: a phone that is off, or one that does not get messages.
   * Writing again to the same place may be useless, so a person looks at it.
   */
  async notDelivered({ ref, reason }: { ref: string; reason: string }): Promise<boolean> {
    return this.#commit(() => {
      for (const job of this.state.jobs.values()) {
        const sent = job.log.findLast((event) => event.type === 'delivered' && event.ref === ref);
        if (sent?.type !== 'delivered') continue;
        if (job.messages.some(({ id, dropped }) => id === sent.id && dropped)) return [];
        const drafts: Draft[] = [{ job: job.id, by: sent.by, fact: { type: 'refused', act: 'deliver', service: 'messages', reason: reason.slice(0, 200), message: sent.id } }];
        // One decision is enough, however many messages are lost.
        if (!job.closed && !job.hold && !job.open.some(({ why }) => why === 'refused')) drafts.push(this.#ask(job.id, { kind: 'person', by: AGENTS.find((agent) => agent === sent.by) ?? 'desk', why: 'refused' }));
        return drafts;
      }
      return [];
    });
  }

  /* ---------- what the owner does ---------- */

  /** Answers a decision. If somebody already did, nothing happens and it says so. */
  async settle(id: string, settlement: Settlement): Promise<boolean> {
    return this.#commit(() => {
      for (const job of this.state.jobs.values()) {
        const decision = job.open.find((other) => other.id === id);
        if (!decision) continue;
        if (!choicesOf(decision).includes(settlement.how)) return [];
        const { facts, own, lines } = afterSettling(job, decision, settlement, this.#options.now());
        const drafts: Draft[] = [{ job: job.id, by: 'owner', fact: { type: 'settled', decision: id, settlement } }];
        for (const fact of facts) drafts.push({ job: job.id, by: 'owner', fact });
        if (own) drafts.push({ job: job.id, by: 'owner', fact: { type: 'said', id: this.#options.id(), text: own.trim().slice(0, 2_000), lines: [] } });
        // With the conversation in the hands of a person, it is that person who says it.
        if (lines.length > 0 && !job.hold) drafts.push(this.#said(job, decision.by, lines));
        if (settlement.how === 'answer' && settlement.keep && decision.question) {
          const text = settlement.text.trim();
          const name = decision.question;
          drafts.push({ job: null, by: 'owner', fact: { type: 'learned', topic: { id: `own-${id}`, name: { en: name, es: name }, answer: { en: text, es: text }, learned: true } } });
        }
        return drafts;
      }
      return [];
    });
  }

  takeOver = (job: string): Promise<boolean> => this.#onJob(job, ({ hold, closed }) => (hold || closed ? [] : [{ type: 'hold', on: true }]));
  giveBack = (job: string): Promise<boolean> => this.#onJob(job, ({ hold }) => (hold ? [{ type: 'hold', on: false }] : []));
  close = (job: string): Promise<boolean> => this.#onJob(job, ({ closed }) => (closed ? [] : [{ type: 'closed', as: 'by_owner' satisfies Closed }]));

  /** Writes in the place of the agents. To do it, the conversation has to be in the hands of the owner. */
  write = (job: string, text: string): Promise<boolean> =>
    this.#onJob(job, ({ hold }) => (hold && text.trim() ? [{ type: 'said', id: this.#options.id(), text: text.trim().slice(0, 2_000), lines: [] }] : []));

  setAgent = (agent: AgentId, on: boolean): Promise<boolean> =>
    this.#commit(() => (this.state.paused.has(agent) !== on ? [] : [{ job: null, by: 'owner', fact: { type: 'agent', agent, on } }]));

  setRule = (rule: keyof Rules, to: number): Promise<boolean> =>
    this.#commit(() => (this.state.rules[rule] === to || !Number.isFinite(to) || to < 0 ? [] : [{ job: null, by: 'owner', fact: { type: 'rule', rule, from: this.state.rules[rule], to } }]));

  forget = (topic: string): Promise<boolean> =>
    this.#commit(() => (this.state.topics.some(({ id, learned }) => id === topic && learned) ? [{ job: null, by: 'owner', fact: { type: 'forgot', topic } }] : []));

  /** Tries now a service that was given for lost, without waiting for its turn. */
  async tryAgain(service: ServiceId): Promise<void> {
    await this.#commit(() => (this.state.services[service].ok ? [] : [{ job: null, by: 'owner', fact: { type: 'service', service, ok: false, probe: this.#options.now() } }]));
    await this.run();
  }

  /* ---------- what ended long ago ---------- */

  /**
   * Jobs that ended before this moment leave the memory, so that a company with years of work opens as fast as a new one.
   * They stay in the store, and come back whole if their customer writes again. Returns how many left.
   */
  rest(before: Ms): Promise<number> {
    return this.#inTurn(async () => {
      const { store, now } = this.#options;
      const { state } = this;
      const old = [...state.jobs.values()].filter((job) => {
        if (!job.closed || job.changed >= before || this.busy.has(job.id)) return false;
        // The next numbers are counted from the last ones, so whoever has them stays: the last job, invoice and event.
        if (job.n === state.nextJob - 1 || invoicesOf(job).includes(state.nextInvoice - 1) || job.log.at(-1)?.seq === state.seq) return false;
        const step = next(job, state, now());
        return !('act' in step) && step.wait === 'nobody';
      });
      if (!store.rest || old.length === 0) return 0;
      await store.rest(old);
      for (const job of old) {
        state.jobs.delete(job.id);
        this.#phones.delete(job.phone);
        for (const number of invoicesOf(job)) this.#invoices.delete(number);
        this.#wake.delete(job.id);
        this.#dirty.delete(job.id);
        for (const event of job.log) {
          if (event.type === 'heard' || event.type === 'paid' || event.type === 'odd_payment') state.seen.delete(event.external);
          if (event.type === 'alerted') state.alerted.delete(event.key);
        }
      }
      this.#notify([]);
      return old.length;
    });
  }

  /** Somebody from long ago is back: their job returns with everything that happened, and goes on from there. */
  async #wakeUp(who: { phone: string } | { invoice: number }): Promise<void> {
    const events = await this.#options.store.wake?.(who);
    if (!events || events.length === 0) return;
    for (const event of events) this.#take(event);
    this.#notify(events);
  }

  /* ---------- the loop ---------- */

  /** Does everything that can be done now, and ends when only waiting is left. */
  run(): Promise<void> {
    this.#running ??= this.#untilQuiet();
    return this.#running;
  }

  /** What arrives when it was about to end is done too: whoever called would not come back for it. */
  async #untilQuiet(): Promise<void> {
    try {
      do await this.#work();
      while (this.#dirty.size > 0 && !this.#halted);
    } finally {
      this.#running = undefined;
    }
  }

  /** The next moment when there will be something to do. */
  nextWake(only?: string): Ms | null {
    let first: Ms | null = null;
    for (const [id, at] of this.#wake) if ((!only || id === only) && (first === null || at < first)) first = at;
    return first;
  }

  subscribe = (listener: (events: readonly Event[]) => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** As a power cut: nothing else is written, not even what was half done. */
  halt(): void {
    this.#halted = true;
    this.busy.clear();
    this.#notify([]);
  }
  get halted(): boolean {
    return this.#halted;
  }

  async #work(): Promise<void> {
    const together = this.#options.together ?? 8;
    const active = new Set<Promise<void>>();
    const start = (work: Promise<void>): void => {
      const done = work.finally(() => active.delete(done));
      active.add(done);
    };
    for (const [id, at] of this.#wake) if (at <= this.#options.now()) this.#dirty.add(id);
    this.#dirty.add(COMPANY);
    for (;;) {
      const waiting: string[] = [];
      for (const id of [...this.#dirty]) {
        if (this.#halted) break;
        this.#dirty.delete(id);
        for (const due of this.#alerts(id)) start(this.#tell(due));
        const job = this.state.jobs.get(id);
        if (!job || this.busy.has(id)) continue;
        const step = next(job, this.state, this.#options.now());
        if (!('act' in step)) continue;
        // Only one step at a time tries a service that is lost. The others hear about it when it ends.
        if (step.uses && !this.state.services[step.uses].ok) {
          if (this.#probing.has(step.uses)) continue;
          this.#probing.add(step.uses);
        }
        if (active.size >= together) {
          waiting.push(id);
          if (step.uses) this.#probing.delete(step.uses);
          continue;
        }
        this.busy.set(id, step);
        start(this.#step(id, step));
      }
      for (const id of waiting) this.#dirty.add(id);
      if (active.size === 0) {
        if (this.#dirty.size === 0 || this.#halted) return;
        continue;
      }
      await Promise.race(active);
    }
  }

  async #step(id: string, step: Doing): Promise<void> {
    try {
      this.#notify([]);
      const job = this.state.jobs.get(id);
      if (job && this.#options.pace) await this.#options.pace(step, job);
      // During the pause the owner may have taken the conversation, or the customer may have written again.
      const now = this.state.jobs.get(id);
      if (!now || this.#halted) return;
      const still = next(now, this.state, this.#options.now());
      if ('act' in still && still.act === step.act && still.by === step.by) await this.#do(now, step);
    } catch (problem) {
      if (!(problem instanceof Halted)) this.#options.report?.(problem);
    } finally {
      this.busy.delete(id);
      if (step.uses) this.#probing.delete(step.uses);
      if (this.#moves(id, step)) this.#dirty.add(id);
      this.#notify([]);
    }
  }

  /** A step that leaves the job exactly as it was would be taken for ever. After three times, the job waits for something new. */
  #moves(id: string, step: Doing): boolean {
    const job = this.state.jobs.get(id);
    if (!job || this.#halted) return false;
    const after = next(job, this.state, this.#options.now());
    const mark = `${step.act}/${job.log.length}`;
    if (!('act' in after) || `${after.act}/${job.log.length}` !== mark || !this.#stuck.has(`${id}/${mark}`)) {
      this.#stuck.set(`${id}/${mark}`, 1);
      if (this.#stuck.size > 1_000) this.#stuck.clear();
      return true;
    }
    const times = (this.#stuck.get(`${id}/${mark}`) ?? 0) + 1;
    this.#stuck.set(`${id}/${mark}`, times);
    if (times < 3) return true;
    this.#options.report?.(new Error(`${id} does not move: ${step.act}`));
    return false;
  }

  /** How each step is done. */
  async #do(job: Job, { act, by, uses }: Doing): Promise<void> {
    const { services, company } = this.#options;
    const { state } = this;
    const save = (make: (job: Job) => (Fact | Draft)[]): Promise<boolean> =>
      this.#commit(() => {
        const current = state.jobs.get(job.id);
        return current ? make(current).map((one) => ('fact' in one ? one : { job: job.id, by, fact: one })) : [];
      });
    /** Calls outside, and writes what the answer means. When there is no answer, it writes that. */
    const call = async <T>(ask: () => Promise<T>, make: (answer: T, job: Job) => (Fact | Draft)[]): Promise<void> => {
      if (!uses) throw new Error(`${act} does not say which service it uses`);
      let answer: T;
      try {
        answer = await this.#patiently(ask);
      } catch (problem) {
        if (problem instanceof ServiceError && problem.kind === 'refused') await save((now) => [{ type: 'refused', act, service: uses, reason: problem.message }, ...(act === 'deliver' && isLastWord(now) ? [] : [this.#ask(now.id, { kind: 'person', by, why: 'refused' })])]);
        else await this.#failed(job.id, by, act, uses, problem);
        return;
      }
      await this.#back(uses);
      await save((now) => make(answer, now));
    };

    switch (act) {
      case 'read': {
        const fresh = job.messages.filter(({ id }) => job.unread.includes(id));
        const ids = fresh.map(({ id }) => id);
        const touched = fresh.flatMap(({ tap }): Ask[] => (tap ? [tap] : []));
        const written = fresh.filter(({ tap }) => !tap);
        // A touch on a button says exactly one thing: no AI is needed to know which.
        if (written.length === 0) return void (await save((now) => (now.hold ? [] : [{ type: 'read', ids, reading: { asks: touched } }])));
        return call(
          () => services.ai.read({ company, topics: state.topics, job, fresh: written, now: this.#options.now() }),
          (reading, now) => (now.hold ? [] : [{ type: 'read', ids, reading: settleReading(now, { ...reading, asks: [...touched, ...reading.asks] }) }]),
        );
      }
      case 'respond':
        return void (await save((now) => {
          const answer = respond(now, state, this.#options.now());
          return [{ type: 'responded' }, ...answer.facts, ...answer.decisions.map((decision) => this.#ask(now.id, decision)), ...(answer.lines.length > 0 ? [this.#said(now, by, answer.lines, answer.card)] : [])];
        }));
      case 'ask':
        return void (await save((now) => {
          const step = next(now, state, this.#options.now());
          if (!('act' in step) || step.act !== 'ask') return [];
          return [this.#said(now, by, [{ say: 'ask', what: question(now, company) ?? 'work', want: now.want }])];
        }));
      case 'write_quote':
        return void (await save((now) => [writeQuote(now, state)]));
      case 'ask_quote':
      case 'ask_price':
        return void (await save((now) => [this.#ask(now.id, { kind: act === 'ask_price' ? 'price' : 'quote', by, version: now.quote?.version }), this.#said(now, by, [{ say: 'checking' }])]));
      case 'send_quote':
        return void (await save((now) => {
          const { quote } = now;
          if (!quote || quote.total === null) return [];
          const changed = now.log.some((event) => event.type === 'said' && event.card?.kind === 'quote');
          const until = this.#options.now() + company.quoteDays * 24 * hours(1);
          return [this.#said(now, by, [{ say: 'quote', version: quote.version, total: quote.total, want: now.want, until, changed }], { kind: 'quote', version: quote.version })];
        }));
      case 'find_times': {
        const days = workDays(job.want, company);
        const { after } = job;
        return call(
          // Nobody starts today: the crews leave early in the morning.
          () => services.calendar.free({ days, from: Math.max(dayAt(this.#options.now(), company.timeZone, 1, 0), after?.from ?? 0), weekday: after?.weekday }),
          (free, now) => {
            let slots = free;
            if (slots.length === 0) return [this.#ask(now.id, { kind: 'person', by, why: 'no_times' }), this.#said(now, by, [{ say: 'person', why: 'no_times' }])];
            const lost = now.log.findLast(({ type }) => type === 'times' || type === 'taken')?.type === 'taken';
            const first = !now.log.some(({ type }) => type === 'times');
            const named = after?.exact && after.from !== undefined ? slots.find(({ start }) => daysBetween(after.from ?? 0, start, company.timeZone) === 0) : undefined;
            if (named) slots = [named];
            const full = !named && (after?.exact === true || (after?.weekday !== undefined && !slots.some(({ start }) => local(start, company.timeZone).weekday === after.weekday)));
            return [{ type: 'times', slots }, this.#said(now, by, [lost ? { say: 'taken', slots } : { say: 'times', days, slots, full, first, yes: named !== undefined }], { kind: 'times', slots })];
          },
        );
      }
      case 'book': {
        const { visit } = job;
        if (!visit) return;
        return call(
          () => services.calendar.book({ key: `${job.id}/visit/${visit.at}`, slot: visit.slot, title: job.name ?? job.phone, address: job.address ?? '' }),
          (answer, now) => ('taken' in answer ? [{ type: 'taken', slot: visit.slot }] : [{ type: 'booked', ref: answer.ref, repeated: answer.repeated }, this.#said(now, by, [{ say: 'booked', slot: visit.slot }], { kind: 'visit', slot: visit.slot })]),
        );
      }
      case 'unbook': {
        const { visit, leaving } = job;
        if (!visit || !(leaving || job.closed)) return;
        const { ref, slot } = visit;
        const which = ref ? { ref } : { booking: `${job.id}/visit/${visit.at}` };
        return call(
          () => services.calendar.cancel({ key: `${job.id}/leave/${ref ?? visit.at}`, ...which }),
          (_done, now) => [{ type: 'unbooked', slot, why: leaving ?? 'closed' }, ...(leaving === 'cancel' ? [{ type: 'closed', as: 'cancelled' } satisfies Fact, this.#said(now, by, [{ say: 'cancelled' }])] : [])],
        );
      }
      case 'remind_visit':
        return void (await save((now) => (now.visit ? [this.#said(now, by, [{ say: 'visit_soon', slot: now.visit.slot }])] : [])));
      case 'ask_done':
        return void (await save((now) => [this.#ask(now.id, { kind: 'done', by })]));
      case 'make_invoice':
        return void (await save((now) => (typeof now.quote?.total === 'number' ? [{ type: 'invoiced', number: state.nextInvoice, total: now.quote.total }] : [])));
      case 'create_invoice': {
        const { invoice, quote } = job;
        if (!invoice || !quote) return;
        return call(
          () => services.payments.invoice({ key: `${job.id}/invoice/${invoice.number}`, number: invoice.number, to: job.name ?? job.phone, lines: quote.lines, off: quote.off, total: invoice.total }),
          (answer, now) => [{ type: 'invoice_ready', ref: answer.ref, repeated: answer.repeated }, this.#said(now, by, [{ say: 'invoice', number: invoice.number, total: invoice.total }], { kind: 'invoice', number: invoice.number })],
        );
      }
      case 'receipt':
        return void (await save((now) => [...(now.thanked ? [] : [this.#said(now, by, [{ say: 'paid', total: now.invoice?.total ?? 0 }])]), ...(now.open.length > 0 ? [] : [{ type: 'closed', as: 'paid' } as const])]));
      case 'ask_unpaid':
        return void (await save((now) => [this.#ask(now.id, { kind: 'person', by, why: 'unpaid' })]));
      case 'nudge':
        return void (await save((now) => {
          const about = !now.quote?.sent ? 'question' : !now.quote.accepted ? 'quote' : now.invoice ? 'invoice' : 'times';
          const n = now.nudges + 1;
          return [{ type: 'nudged' }, this.#said(now, by, [{ say: 'nudge', about, n, last: n >= state.rules.followUps, number: now.invoice?.number }])];
        }));
      case 'say_sorry': {
        const step = next(job, state, this.#options.now());
        const service = !state.services.ai.ok && job.unread.length > 0 ? 'ai' : 'calendar';
        if (!('act' in step) || step.act !== 'say_sorry') return;
        return void (await save((now) => [{ type: 'sorry', service }, this.#said(now, by, [{ say: 'service_down', service }])]));
      }
      case 'give_up':
        return void (await save(() => [{ type: 'closed', as: 'no_answer' }]));
      case 'end_again':
        return void (await save((now) => (now.aside && now.open.length === 0 ? [{ type: 'closed', as: now.aside }] : [])));
      case 'deliver': {
        const message = job.messages.find((one) => one.from !== 'customer' && one.sent === undefined && !one.dropped);
        if (!message) return;
        return call(
          () => services.messages.send({ key: message.id, to: job.phone, text: message.text, lang: job.lang, job, message }),
          (answer) => [{ job: job.id, by: message.from as Message['from'] & Who, fact: { type: 'delivered', id: message.id, ref: answer.ref, repeated: answer.repeated } }],
        );
      }
      default: {
        const never: never = act;
        throw new Error(`Nobody knows how to do ${String(never)}`);
      }
    }
  }

  async #patiently<T>(ask: () => Promise<T>): Promise<T> {
    const patience = this.#options.patience ?? 20_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([ask(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new ServiceError('down', 'It took too long')), patience); })]);
    } finally {
      clearTimeout(timer);
    }
  }

  async #failed(id: string, by: AgentId, act: Act, service: ServiceId, problem: unknown): Promise<void> {
    if (!(problem instanceof ServiceError)) this.#options.report?.(problem);
    await this.#commit(() => {
      const job = this.state.jobs.get(id);
      if (!job) return [];
      const known = this.state.services[service];
      const now = this.#options.now();
      const lost: Draft = { job: null, by: 'system', fact: { type: 'service', service, ok: false, probe: now + (PROBE[Math.min(known.tries, PROBE.length - 1)] ?? 0) } };
      if (!known.ok) return [lost];
      const attempt = (job.trouble?.act === act ? job.trouble.attempts : 0) + 1;
      const wait = RETRY[attempt - 1];
      const failed: Draft = { job: id, by, fact: { type: 'failed', act, service, attempt, next: wait === undefined ? null : now + wait } };
      return wait === undefined ? [failed, lost] : [failed];
    });
  }

  async #back(service: ServiceId): Promise<void> {
    if (!this.state.services[service].ok) await this.#commit(() => (this.state.services[service].ok ? [] : [{ job: null, by: 'system', fact: { type: 'service', service, ok: true } }]));
  }

  /* ---------- alerts for the owner ---------- */

  /** What the owner has to hear now about this job, or about the company. It also notes when to look again. */
  #alerts(id: string): Due[] {
    const { state } = this;
    const now = this.#options.now();
    const channel = state.services.alerts;
    const closedUntil = !channel.ok && channel.probe !== undefined && now < channel.probe ? channel.probe : null;
    const due: Due[] = [];
    let wake: Ms | null = null;
    const later = (at: Ms | undefined): void => { if (at !== undefined && (wake === null || at < wake)) wake = at; };
    const add = (one: Due): void => {
      if (state.alerted.has(one.key) || this.#telling.has(one.key)) return;
      if (closedUntil !== null) return later(closedUntil);
      due.push(one);
    };

    const job = state.jobs.get(id);
    if (job) {
      const step = next(job, state, now);
      if (!('act' in step)) later(step.until);
      for (const decision of job.open) {
        if (decision.times === 0) add({ key: `decision/${decision.id}/0`, job, decision });
        else if (decision.times <= REMINDERS && state.rules.remindOwnerHours > 0) {
          const at = awake((decision.last ?? decision.at) + hours(state.rules.remindOwnerHours), state.rules, state.company);
          if (now >= at) add({ key: `decision/${decision.id}/${decision.times}`, job, decision, again: true });
          else later(at);
        }
      }
    } else if (id === COMPANY) {
      for (const service of Object.keys(state.services) as ServiceId[]) {
        const { ok, since } = state.services[service];
        if (!ok && service !== 'alerts') add({ key: `service/${service}/${since}`, service });
      }
      const close = dayAt(now, state.company.timeZone, 0, state.company.close + 1);
      if (now < close) later(close);
      else {
        if (state.jobs.size > 0) add({ key: `day/${close}`, day: close });
        later(dayAt(now, state.company.timeZone, 1, state.company.close + 1));
      }
    }
    if (wake === null) this.#wake.delete(id);
    else this.#wake.set(id, wake);
    return due;
  }

  async #tell(due: Due): Promise<void> {
    this.#telling.add(due.key);
    try {
      const alert = this.#alert(due);
      const answer = alert ? await this.#patiently(() => this.#options.services.alerts.tell(alert)) : { ref: '' };
      await this.#back('alerts');
      await this.#commit(() => [{ job: due.job?.id ?? null, by: 'system', fact: { type: 'alerted', key: due.key, decision: due.decision?.id, repeated: answer.repeated } }]);
    } catch (problem) {
      if (problem instanceof Halted) return;
      if (!(problem instanceof ServiceError)) this.#options.report?.(problem);
      await this.#commit(() => {
        const { tries } = this.state.services.alerts;
        return [{ job: null, by: 'system', fact: { type: 'service', service: 'alerts', ok: false, probe: this.#options.now() + (PROBE[Math.min(tries, PROBE.length - 1)] ?? 0) } }];
      }).catch(() => undefined);
    } finally {
      this.#telling.delete(due.key);
      this.#dirty.add(due.job?.id ?? COMPANY);
    }
  }

  #alert(due: Due): Alert | null {
    if (due.decision && due.job) return { key: due.key, about: 'decision', decision: due.decision, job: due.job, again: due.again ?? false };
    if (due.service) {
      const { service } = due;
      let waiting = 0;
      for (const job of this.state.jobs.values()) {
        const step = atRest(job) ? null : next(job, this.state, this.#options.now());
        if (step && ('act' in step ? step.act === 'say_sorry' : step.wait === 'service' && step.service === service)) waiting += 1;
      }
      return { key: due.key, about: 'service', service, waiting };
    }
    if (due.day === undefined) return null;
    const summary = summarize(this.state, dayAt(due.day, this.state.company.timeZone, 0, 0), due.day);
    return summary.wrote + summary.booked + summary.paid + summary.waiting === 0 ? null : { key: due.key, about: 'day', summary };
  }

  /* ---------- writing ---------- */

  #said(job: Job, by: AgentId, lines: Line[], card?: Card): Draft {
    const { company, now, id, both } = this.#options;
    const all: Line[] = job.met || lines.some(({ say }) => say === 'stopped') ? lines : [{ say: 'hello' }, ...lines];
    const words = (lang: Lang): string => this.#options.voice(all, { job: { ...job, lang }, company, topics: this.state.topics, now: now() });
    return { job: job.id, by, fact: { type: 'said', id: id(), text: words(job.lang), alt: both ? { en: words('en'), es: words('es') } : undefined, lines: all, card } };
  }

  #ask(job: string, asked: Asked): Draft {
    return { job, by: asked.by, fact: { type: 'asked_owner', decision: { ...asked, id: this.#options.id(), at: this.#options.now(), times: 0 } } };
  }

  #onJob(id: string, make: (job: Job) => Fact[]): Promise<boolean> {
    return this.#commit(() => {
      const job = this.state.jobs.get(id);
      return job ? make(job).map((fact) => ({ job: id, by: 'owner', fact })) : [];
    });
  }

  /**
   * The only door to the state. Changes enter one after another: `make` always looks at the state as the previous one left it,
   * and what it returns is saved before anybody can see it.
   */
  #commit(make: () => Draft[], first?: () => Promise<void> | undefined): Promise<boolean> {
    return this.#inTurn(async () => {
      await first?.();
      const drafts = make();
      if (drafts.length === 0) return false;
      const at = this.#options.now();
      const events = drafts.map(({ job, by, fact }, index): Event => ({ seq: this.state.seq + index + 1, at, job, by, ...fact }));
      await this.#options.store.append(events);
      for (const event of events) this.#take(event);
      this.#notify(events);
      return true;
    });
  }

  /** One after another, in the order in which they were asked for. */
  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = this.#writing.then(() => {
      if (this.#halted) throw new Halted();
      return work();
    });
    this.#writing = turn.catch(() => undefined);
    return turn;
  }

  #take(event: Event): void {
    apply(this.state, event);
    if (event.job !== null) {
      this.#dirty.add(event.job);
      if (event.type === 'opened') this.#phones.set(event.phone, event.job);
      if (event.type === 'invoiced') this.#invoices.set(event.number, event.job);
      return;
    }
    this.#dirty.add(COMPANY);
    // A rule, an agent or a service changes what every open job can do.
    if (event.type !== 'alerted' && event.type !== 'learned' && event.type !== 'forgot') for (const job of this.state.jobs.values()) if (!atRest(job)) this.#dirty.add(job.id);
  }

  #notify(events: readonly Event[]): void {
    this.version += 1;
    for (const listener of this.#listeners) listener(events);
  }
}

/**
 * The message that waits to go out is a goodbye: the job ended, or they asked for silence. Services such as Twilio block a phone by
 * themselves as soon as it writes "stop", so the answer to that never arrives, and nobody has to look at it.
 */
function isLastWord(job: Job): boolean {
  const waiting = job.messages.find((message) => message.from !== 'customer' && message.sent === undefined && !message.dropped);
  return job.closed !== undefined || job.log.some((event) => event.type === 'said' && event.id === waiting?.id && event.lines.some(({ say }) => say === 'stopped'));
}

/** All the invoices that this customer has had. When they ask for more work, the job only keeps the last one. */
export const invoicesOf = (job: Job): number[] => job.log.flatMap((event) => (event.type === 'invoiced' ? [event.number] : []));

/** What happened between two moments, counted from the events. */
export function summarize(state: State, from: Ms, to: Ms): Summary {
  const summary: Summary = { from, to, wrote: 0, answered: 0, quoted: 0, booked: 0, paid: 0, waiting: 0 };
  for (const job of state.jobs.values()) {
    summary.waiting += job.open.length;
    let wrote = false;
    for (const event of job.log) {
      if (event.at < from || event.at > to) continue;
      if (event.type === 'heard') wrote = true;
      if (event.type === 'said' && AGENTS.includes(event.by as AgentId)) summary.answered += 1;
      if (event.type === 'said' && event.card?.kind === 'quote') summary.quoted += job.quote?.total ?? 0;
      if (event.type === 'booked') summary.booked += 1;
      if (event.type === 'paid') summary.paid += event.amount;
    }
    if (wrote) summary.wrote += 1;
  }
  return summary;
}
