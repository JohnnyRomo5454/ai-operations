import { add, isEmpty, nothing } from './trade.ts';
import { DAY } from './zone.ts';
import { LATER } from './rules.ts';
import type { Company, Event, Job, ServiceId, ServiceState, Settlement, State, Want } from './types.ts';

const SERVICES: ServiceId[] = ['ai', 'messages', 'calendar', 'payments', 'alerts'];

export function emptyState(company: Company): State {
  return {
    company,
    rules: { ...company.rules },
    topics: [...company.topics],
    jobs: new Map(),
    paused: new Set(),
    services: Object.fromEntries(SERVICES.map((id) => [id, { ok: true, tries: 0 }])) as Record<ServiceId, ServiceState>,
    seen: new Set(),
    alerted: new Set(),
    nextJob: 1001,
    nextInvoice: 2001,
    seq: 0,
    log: [],
  };
}

/**
 * The state is what results of applying every event in order. Nothing else changes it, so a server that starts again
 * reads the events and is exactly where it was.
 *
 * A job is never changed in place: whoever holds the old one keeps seeing it as it was.
 */
export function apply(state: State, event: Event): void {
  // The events of a job that comes back after a long time are older than the last one.
  state.seq = Math.max(state.seq, event.seq);
  if (event.job === null) {
    state.log.push(event);
    company(state, event);
    return;
  }
  if (event.type === 'opened') {
    state.nextJob = Math.max(state.nextJob, event.n + 1);
    state.jobs.set(event.job, {
      id: event.job, n: event.n, at: event.at, changed: event.at, lang: event.lang, phone: event.phone, name: event.name, address: event.address,
      want: nothing(), messages: [], unread: [], heard: event.at, met: false, asks: [], asked: null, misses: 0,
      open: [], settled: [], slots: [], hold: false, nudges: 0, log: [event],
    });
    return;
  }
  const before = state.jobs.get(event.job);
  if (!before) return;
  if (event.type === 'heard') state.seen.add(event.external);
  if (event.type === 'paid' || event.type === 'odd_payment') state.seen.add(event.external);
  if (event.type === 'invoiced') state.nextInvoice = Math.max(state.nextInvoice, event.number + 1);
  if (event.type === 'alerted') state.alerted.add(event.key);
  const after = change({ ...before, log: [...before.log, event] }, event, state);
  if (event.type !== 'alerted') after.changed = event.at;
  state.jobs.set(event.job, after);
}

/** This event is already in the state. The events of each job arrive in order, although a whole job can arrive late. */
export function knows(state: State, { job, seq }: Event): boolean {
  const log = job === null ? state.log : state.jobs.get(job)?.log;
  return (log?.at(-1)?.seq ?? 0) >= seq;
}

function company(state: State, event: Event): void {
  switch (event.type) {
    case 'agent':
      if (event.on) state.paused.delete(event.agent);
      else state.paused.add(event.agent);
      return;
    case 'rule':
      state.rules = { ...state.rules, [event.rule]: event.to };
      return;
    case 'service': {
      const known = state.services[event.service];
      state.services[event.service] = event.ok ? { ok: true, tries: 0 } : { ok: false, since: known.ok ? event.at : known.since, probe: event.probe, tries: known.tries + 1 };
      return;
    }
    case 'learned':
      state.topics = [...state.topics.filter(({ id }) => id !== event.topic.id), event.topic];
      return;
    case 'forgot':
      state.topics = state.topics.filter(({ id }) => id !== event.topic);
      return;
    case 'alerted':
      state.alerted.add(event.key);
      return;
    default:
  }
}

/** What each event does to its job. */
function change(job: Job, event: Event, state: State): Job {
  switch (event.type) {
    case 'heard':
      job.messages = [...job.messages, { id: event.id, at: event.at, from: 'customer', text: event.text, alt: event.alt, tap: event.tap }];
      job.unread = [...job.unread, event.id];
      job.heard = event.at;
      job.nudges = 0;
      job.turn = undefined;
      return job;

    case 'read': {
      const { reading, ids } = event;
      job.trouble = undefined;
      job.sorry = undefined;
      job.unread = job.unread.filter((id) => !ids.includes(id));
      job.asks = [...job.asks, ...reading.asks];
      if (reading.lang) job.lang = reading.lang;
      if (reading.name) job.name = reading.name;
      if (reading.address) job.address = reading.address;
      // They said something new: what was asked last is asked again, with what is known now.
      if (reading.want || reading.name || reading.address) job.asked = null;
      if (reading.want && !isEmpty({ ...reading.want, vague: job.closed || job.aside ? reading.want.vague : false })) {
        // Somebody whose job has ended wants another one: it goes in the same conversation, and starts from zero.
        // "And without the living room?", after saying no to the quote, is still about that one.
        if ((job.closed || job.aside) && !aboutQuote(job, reading.want, event.at)) job = again(job);
        job.closed = undefined;
        const want = add(job.want, reading.want);
        // The price that they had was for something else.
        if (JSON.stringify([want.items, want.flags, want.other]) !== JSON.stringify([job.want.items, job.want.flags, job.want.other])) job = replaceQuote(job, event);
        job.want = want;
        job.aside = undefined;
      } else if (reading.want) {
        const want = add(job.want, reading.want);
        if (JSON.stringify(want.flags) !== JSON.stringify(job.want.flags)) {
          // "And without the ceilings?", from somebody who had said no: it is the same job again.
          job.closed = undefined;
          job.aside = undefined;
          job = replaceQuote(job, event);
        }
        job.want = want;
      }
      return job;
    }

    case 'responded':
      job.misses = job.asks.some(({ k }) => k === 'unclear') ? job.misses + 1 : 0;
      job.asks = [];
      return job;

    case 'said': {
      const from = event.by === 'system' || event.by === 'customer' ? 'desk' : event.by;
      job.messages = [...job.messages, { id: event.id, at: event.at, from, text: event.text, alt: event.alt, card: event.card }];
      job.met = true;
      job.turn = event.at;
      for (const line of event.lines) {
        if (line.say === 'ask') job.asked = line.what;
        if (line.say === 'how_can_i_help') job.asked = 'work';
        if (line.say === 'paid') job.thanked = true;
        if (line.say === 'later') job.turn = event.at + LATER;
        if (line.say === 'visit_soon' && job.visit) job.visit = { ...job.visit, reminded: event.at };
      }
      const { card } = event;
      if (card?.kind === 'quote' && job.quote?.version === card.version) job.quote = { ...job.quote, sent: job.quote.sent ?? event.at, until: job.quote.until ?? event.at + state.company.quoteDays * DAY };
      if (card?.kind === 'times') job.slots = card.slots;
      if (card?.kind === 'invoice' && job.invoice) job.invoice = { ...job.invoice, sent: event.at };
      return job;
    }

    case 'delivered':
      job.trouble = undefined;
      job.messages = job.messages.map((message) => (message.id === event.id ? { ...message, sent: event.at } : message));
      return job;

    case 'quoted': {
      job = replaceQuote(job, event);
      job.aside = undefined;
      job.quote = { version: event.version, at: event.at, lines: event.lines, off: event.off, total: event.total, approved: event.approved };
      job.asked = null;
      return job;
    }

    case 'expired':
      return replaceQuote(job, event);

    case 'asked_owner':
      job.open = [...job.open, event.decision];
      return job;

    case 'alerted':
      job.open = job.open.map((decision) => (decision.id === event.decision ? { ...decision, told: decision.told ?? event.at, last: event.at, times: decision.times + 1 } : decision));
      return job;

    case 'settled': {
      const decision = job.open.find(({ id }) => id === event.decision);
      if (!decision) return job;
      job.open = job.open.filter((other) => other !== decision);
      job.settled = [...job.settled, { ...decision, settled: { at: event.at, how: event.settlement.how } }];
      return settle(job, decision.kind, event.settlement);
    }

    case 'accepted':
      // They wanted a better price, and they take it as it is before anybody answers: there is nothing left to decide.
      job = settled(job, event);
      if (job.quote?.version === event.version) job.quote = { ...job.quote, accepted: event.at };
      job.aside = undefined;
      return job;

    case 'times':
      job.trouble = undefined;
      job.sorry = undefined;
      job.after = undefined;
      job.slots = event.slots;
      return job;

    case 'other_times':
      job.aside = undefined;
      job.slots = [];
      job.after = { from: event.from, weekday: event.weekday, exact: event.exact };
      return job;

    case 'chose':
      job.visit = { slot: event.slot, at: event.at };
      return job;

    case 'booked':
      job.trouble = undefined;
      job.sorry = undefined;
      job.slots = [];
      if (job.visit) job.visit = { ...job.visit, ref: event.ref, at: event.at };
      return job;

    case 'taken':
      job.trouble = undefined;
      job.visit = undefined;
      job.slots = [];
      return job;

    case 'leave':
      job.leaving = event.why;
      return job;

    case 'unbooked':
      job.trouble = undefined;
      job.leaving = undefined;
      job.visit = undefined;
      job.slots = [];
      return job;

    case 'work_done':
      job.done = event.at;
      return job;

    case 'work_not_done':
      job.askDoneAt = event.next;
      return job;

    case 'invoiced':
      job.invoice = { number: event.number, total: event.total, at: event.at };
      return job;

    case 'invoice_ready':
      job.trouble = undefined;
      if (job.invoice) job.invoice = { ...job.invoice, ref: event.ref };
      return job;

    case 'paid':
      job.paid = event.at;
      return job;

    case 'nudged':
      job.nudges += 1;
      return job;

    case 'closed':
      job.closed = { as: event.as, at: event.at };
      job.aside = undefined;
      // Whoever closes it has read what was there.
      if (event.by === 'owner') job.unread = [];
      job.asks = [];
      job.asked = null;
      job.leaving = undefined;
      job.turn = undefined;
      job.settled = [...job.settled, ...job.open.map((decision) => ({ ...decision, settled: { at: event.at, how: 'replaced' as const } }))];
      job.open = [];
      job.hold = false;
      return job;

    case 'reopened':
      job.aside = event.aside ? job.closed?.as : undefined;
      job.closed = undefined;
      return job;

    case 'hold':
      job.hold = event.on;
      if (event.on) {
        job.asks = [];
        job.asked = null;
        // What an agent wrote and has not gone out does not go out after a person takes the conversation.
        job.messages = job.messages.map((message) => (message.from !== 'customer' && message.from !== 'owner' && message.sent === undefined ? { ...message, dropped: 'taken' } : message));
      } else {
        job.misses = 0;
        job.turn = event.at;
      }
      return job;

    case 'failed':
      job.trouble = { act: event.act, service: event.service, attempts: event.attempt, since: job.trouble?.act === event.act ? job.trouble.since : event.at, next: event.next };
      return job;

    case 'refused':
      job.trouble = undefined;
      // It is not going to arrive, so it does not stay in the queue.
      if (event.act === 'deliver') {
        const id = event.message ?? job.messages.find((message) => message.from !== 'customer' && message.sent === undefined && !message.dropped)?.id;
        job.messages = job.messages.map((message) => (message.id === id ? { ...message, dropped: event.message ? 'undelivered' : 'refused' } : message));
      }
      return job;

    case 'sorry':
      job.sorry = event.service;
      return job;

    default:
      return job;
  }
}

/** The quote is not valid any more, and what the owner had to say about it, neither. */
function replaceQuote(job: Job, event: Event): Job {
  job = settled(job, event);
  job.quote = undefined;
  return job;
}

/** What waits for the owner about the quote does not wait any more. */
function settled(job: Job, event: Event): Job {
  const about = (kind: string): boolean => kind === 'quote' || kind === 'price' || kind === 'discount';
  const old = job.open.filter(({ kind }) => about(kind));
  if (old.length > 0) {
    job.settled = [...job.settled, ...old.map((decision) => ({ ...decision, settled: { at: event.at, how: 'replaced' as const } }))];
    job.open = job.open.filter(({ kind }) => !about(kind));
  }
  return job;
}

/** They change how many of something that is in a quote that they never accepted, and that is still good. */
const aboutQuote = ({ quote, want }: Job, more: Want, now: number): boolean =>
  quote !== undefined && quote.accepted === undefined && (quote.until ?? 0) > now && more.items.length > 0 && more.other.length === 0 && more.items.every(({ id }) => want.items.some((item) => item.id === id));

/** The same customer and the same conversation, with nothing of the job that ended. */
const again = (job: Job): Job => ({
  ...job, want: nothing(), quote: undefined, slots: [], after: undefined, visit: undefined, leaving: undefined, done: undefined, askDoneAt: undefined,
  invoice: undefined, paid: undefined, thanked: undefined, closed: undefined, aside: undefined, asked: null, nudges: 0, misses: 0,
});

function settle(job: Job, kind: string, { how }: Settlement): Job {
  if (how === 'approve' && job.quote) job.quote = { ...job.quote, approved: true };
  if (kind === 'person') job.misses = 0;
  // The customer keeps waiting for us until the next message, and not the other way round.
  return job;
}
