import { awake, followUpAt, GIVE_UP, hours, INVOICE_WAIT, may, needsOwner, type Act } from './rules.ts';
import { missing } from './trade.ts';
import { dayAt } from './zone.ts';
import type { AgentId, Company, Job, Ms, ServiceId, State } from './types.ts';

/** What a job needs now: a step that somebody has to take, or somebody to wait for. */
export type Step =
  | { act: Act; by: AgentId; uses?: ServiceId }
  | { wait: 'customer' | 'date' | 'nobody'; until?: Ms }
  | { wait: 'owner'; until?: undefined }
  | { wait: 'agent'; agent: AgentId; until?: undefined }
  | { wait: 'service'; service: ServiceId; until?: Ms };

/** The name and the address, when they are missing. */
export const contact = (job: Job): string | null => (job.name ? (job.address ? null : 'address') : job.address ? 'name' : 'contact');
export const question = (job: Job, company: Company): string | null => missing(job.want, company) ?? contact(job);

/** It ended, and nothing of it is left to do. Somebody whose job ended can write again, so to be closed is not enough. */
export const atRest = (job: Job): boolean => job.closed !== undefined && job.unread.length === 0 && job.asks.length === 0 && !(job.visit?.ref && job.done === undefined);

/** The hour of the reminder, the day before. */
const REMIND_HOUR = 10;

/**
 * The whole process, in one function that only looks. It gets a job as it is and says what is next, so there is no list of
 * pending tasks that can be lost or done twice: after a power cut, the same job gives the same answer.
 *
 * To add a step to the process, add it here, say in `rules.ts` who may take it, and in `engine.ts` how it is done.
 */
export function next(job: Job, state: State, now: Ms): Step {
  const { company, rules } = state;

  /** The step, unless its agent is paused or the service that it needs is not answering. */
  const step = (act: Act, by: AgentId, uses?: ServiceId): Step => {
    if (!may(by, act)) throw new Error(`${by} may not do ${act}`);
    if (state.paused.has(by)) return { wait: 'agent', agent: by };
    if (!uses) return { act, by };
    const { trouble } = job;
    const lost = !state.services[uses].ok;
    const until = lost ? state.services[uses].probe : trouble?.act === act && trouble.next !== null ? trouble.next : undefined;
    if (until !== undefined && now < until) {
      // They are waiting for something that is not coming soon: somebody has to tell them.
      if (lost && job.sorry !== uses && (uses === 'ai' || (uses === 'calendar' && !job.closed))) return step('say_sorry', by);
      return { wait: 'service', service: uses, until };
    }
    return { act, by, uses };
  };

  /** It is the turn of the customer. If they say nothing, the agent writes again, and one day it stops. */
  const waiting = (by: AgentId, wait: Ms): Step => {
    if (job.open.length > 0) return { wait: 'owner' };
    const since = job.turn ?? job.changed;
    if (job.nudges < rules.followUps) {
      const at = followUpAt(since, wait, rules, company);
      return now >= at ? step('nudge', by) : { wait: 'customer', until: at };
    }
    const at = awake(since + GIVE_UP, rules, company);
    if (now < at) return { wait: 'customer', until: at };
    return by === 'billing' ? step('ask_unpaid', 'billing') : step('give_up', by);
  };

  const queued = job.messages.find((message) => message.from !== 'customer' && message.sent === undefined && !message.dropped);
  if (queued && queued.from !== 'customer') return queued.from === 'owner' ? ownWords(job, state, now) : step('deliver', queued.from, 'messages');

  if (atRest(job)) return { wait: 'nobody' };
  // Nobody is sent to a job that ended. It goes before reading what they write next, that can be about another job.
  if (job.closed && job.visit?.ref && job.done === undefined) return step('unbook', 'scheduling', 'calendar');
  if (job.hold || job.open.some(({ kind }) => kind === 'person')) return { wait: 'owner' };

  if (job.unread.length > 0) {
    // They may write three messages in a row: all of them get one answer. A touch on a button is already complete.
    const last = job.messages.findLast(({ id }) => id === job.unread.at(-1));
    const ready = last?.tap ? job.heard : job.heard + rules.waitSeconds * 1_000;
    return now < ready ? { wait: 'customer', until: ready } : step('read', 'desk', 'ai');
  }
  if (job.asks.length > 0) return step('respond', 'desk');
  if (job.leaving && job.visit) return step('unbook', 'scheduling', 'calendar');
  // They had said no, or it was paid, and they only had a question: with the answer it ends again, and nobody insists.
  if (job.aside) return job.open.length > 0 ? { wait: 'owner' } : step('end_again', 'desk');

  // The quote.
  const { quote, visit, invoice } = job;
  if (!quote) {
    const what = question(job, company);
    if (!what) return step('write_quote', 'sales');
    return job.asked === what ? waiting('desk', hours(rules.followUpHours)) : step('ask', 'desk');
  }
  if (quote.accepted === undefined) {
    if (quote.sent !== undefined) return waiting('sales', hours(rules.followUpHours));
    if (!needsOwner(quote, rules)) return step('send_quote', 'sales');
    const kind = quote.total === null ? 'price' : 'quote';
    return job.open.some((decision) => decision.kind === kind) ? { wait: 'owner' } : step(kind === 'price' ? 'ask_price' : 'ask_quote', 'sales');
  }

  // The visit.
  if (!visit) return job.slots.length > 0 ? waiting('scheduling', hours(rules.followUpHours)) : step('find_times', 'scheduling', 'calendar');
  if (!visit.ref) return step('book', 'scheduling', 'calendar');
  if (job.done === undefined) {
    const remindAt = dayAt(visit.slot.start, company.timeZone, -1, REMIND_HOUR);
    if (visit.reminded === undefined && visit.at < remindAt && now < visit.slot.start) return now < remindAt ? { wait: 'date', until: remindAt } : step('remind_visit', 'scheduling');
    const over = job.askDoneAt ?? visit.slot.end;
    if (now < over) return { wait: 'date', until: over };
    return job.open.some(({ kind }) => kind === 'done') ? { wait: 'owner' } : step('ask_done', 'scheduling');
  }

  // The money.
  if (!invoice) return step('make_invoice', 'billing');
  if (!invoice.ref) return step('create_invoice', 'billing', 'payments');
  if (job.paid === undefined) return waiting('billing', INVOICE_WAIT);
  // The thanks go at once. The job does not end while the customer waits for an answer of the owner.
  if (job.thanked && job.open.length > 0) return { wait: 'owner' };
  return step('receipt', 'billing');
}

/** What the owner writes goes out even with every agent paused. */
function ownWords(job: Job, state: State, now: Ms): Step {
  const until = !state.services.messages.ok ? state.services.messages.probe : job.trouble?.act === 'deliver' && job.trouble.next !== null ? job.trouble.next : undefined;
  if (until !== undefined && now < until) return { wait: 'service', service: 'messages', until };
  return { act: 'deliver', by: 'desk', uses: 'messages' };
}
