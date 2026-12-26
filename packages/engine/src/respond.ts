import { LATE } from './rules.ts';
import { question } from './next.ts';
import { add, isEmpty, quoteLines } from './trade.ts';
import { sum } from './money.ts';
import { DAY, daysBetween } from './zone.ts';
import type { Ask, Card, Decision, DecisionKind, Fact, Job, Line, Ms, PersonWhy, Reading, Settlement, State, Want } from './types.ts';

/** A decision that is not written yet: the engine gives it its name and its hour. */
export type Asked = { kind: DecisionKind } & Pick<Decision, 'by' | 'version' | 'why' | 'question' | 'percent' | 'amount'>;
export type Answer = { facts: Fact[]; decisions: Asked[]; lines: Line[]; card?: Card };

/**
 * What the reading of the AI becomes before it is written down. A model can say anything, so here it is made to fit what
 * the job allows: nothing learned is told as such, and more work after a signed quote goes to a person.
 */
export function settleReading(job: Job, reading: Reading): Reading {
  const asks = [...reading.asks];
  const person = (why: PersonWhy): void => { if (!asks.some(({ k }) => k === 'person')) asks.push({ k: 'person', why }); };
  let { want } = reading;
  const signed = job.quote?.accepted !== undefined;
  // When a job has ended, more rooms are another job. "And the trim?" alone is not: it is about the one that they had.
  if (want && signed && !((job.closed || job.aside) && !isEmpty(want))) {
    if (want.vague || changes(job.want, want)) person('more_work');
    want = undefined;
  }
  // The crew goes to the address of the calendar, and no agent changes it there.
  if (signed && !job.closed && !job.aside && reading.address && job.address && !same(reading.address, job.address)) person('new_address');
  const learned = Boolean(reading.want) || Boolean(reading.name) || Boolean(reading.address);
  const left = learned ? asks.filter(({ k }) => k !== 'unclear') : asks;
  return { ...reading, want, asks: left.length > 0 ? left : [{ k: learned ? 'told' : 'unclear' }] };
}

const same = (a: string, b: string): boolean => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() === b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const changes = (before: Want, more: Want): boolean => {
  const what = ({ items, flags, other }: Want): string => JSON.stringify([items, Object.entries(flags).sort(), other]);
  return what(add(before, more)) !== what(before);
};

/** Answers everything that the last messages ask, in one message. It decides with the rules, and never with words of the customer. */
export function respond(job: Job, state: State, now: Ms): Answer {
  const facts: Fact[] = [];
  const decisions: Asked[] = [];
  const lines: Line[] = [];
  let card: Card | undefined;
  const { asks, quote, visit, slots } = job;
  /** How it had ended, when it had. They may only have a question, or want it again. */
  const ended = job.closed?.as ?? job.aside;
  const aside: Fact[] = job.closed ? [{ type: 'reopened', aside: true }] : [];
  const back: Fact[] = ended ? [{ type: 'reopened' }] : [];
  const find = <K extends Ask['k']>(k: K): Extract<Ask, { k: K }> | undefined => asks.find((ask): ask is Extract<Ask, { k: K }> => ask.k === k);
  const person = (why: PersonWhy): Answer => {
    decisions.push({ kind: 'person', by: 'desk', why });
    lines.push({ say: 'person', why });
    return { facts: aside, decisions, lines };
  };

  // Who asks for silence gets silence, whatever else the message says. After it, "ok" gets no answer, and a question does.
  if (ended === 'stopped' && asks.every(({ k }) => SILENT.has(k))) return { facts, decisions, lines };
  if (find('stop')) {
    const under = quote?.accepted !== undefined && job.paid === undefined && !ended;
    if (!under) return { facts: [{ type: 'closed', as: 'stopped' }], decisions, lines: [{ say: 'stopped' }] };
    // There is a date or an invoice under way. The agents stop writing, and a person decides how it goes on.
    return { facts: [{ type: 'hold', on: true }], decisions: [{ kind: 'person', by: 'desk', why: 'opted_out' }], lines: [{ say: 'stopped' }] };
  }

  const owed = job.invoice?.sent !== undefined && job.paid === undefined ? job.invoice : undefined;
  for (const ask of asks) {
    if (ask.k !== 'topic' || lines.some((line) => line.say === 'topic' && line.id === ask.id)) continue;
    // With an invoice in front, "how do I pay?" is about that invoice.
    lines.push(ask.id === 'payment' && owed ? { say: 'pay', number: owed.number, total: owed.total } : { say: 'topic', id: ask.id });
  }
  if (find('robot')) lines.push({ say: 'robot' });
  if (find('trick')) lines.push({ say: 'trick' });
  if (find('not_ours')) lines.push({ say: 'not_ours' });

  const wantsPerson = find('person');
  if (wantsPerson) return person(wantsPerson.why);
  if (find('unclear') && job.misses > 0) return person('unclear');

  const unknown = asks.flatMap((ask) => (ask.k === 'unknown' ? [ask.text] : []));
  if (unknown.length > 0) {
    decisions.push({ kind: 'answer', by: 'desk', question: unknown.join(' ') });
    lines.push({ say: 'finding_out' });
    facts.push(...aside);
  }

  const notes = asks.flatMap((ask) => (ask.k === 'note' ? [ask.text] : []));
  if (notes.length > 0) {
    decisions.push({ kind: 'note', by: 'desk', question: notes.join(' ') });
    lines.push({ say: 'passing_on' });
    if (unknown.length === 0) facts.push(...aside);
  }

  const early = visit?.ref !== undefined && visit.slot.start - now > LATE;
  const signed = quote?.accepted !== undefined;
  const finished = job.done !== undefined;
  /** A date is only told as such when the calendar has it. */
  const theirDate = (): Line => (visit?.ref === undefined ? { say: 'service_down', service: 'calendar' } : { say: 'visit', slot: visit.slot });
  /** Where the job is, in one line: what they have to answer, or what they are waiting for. */
  const standing = (): Line[] => {
    if (!quote || (ended && ended !== 'no_answer')) return [];
    if (quote.sent === undefined) return [{ say: 'still_checking' }];
    if (!signed) return [{ say: 'go_ahead' }];
    if (owed) return [{ say: 'pay', number: owed.number, total: owed.total }];
    if (visit && !finished) return [theirDate()];
    return slots.length > 0 ? [{ say: 'which_day' }] : [];
  };
  let ends = false;

  // Once the work is done there is no date to change: what they want is something else, and a person asks what.
  if (finished && (find('cancel') || find('move') || find('when'))) return person('asked');
  if (find('cancel')) {
    if (visit && !early) return person('late_change');
    if (visit) facts.push({ type: 'leave', why: 'cancel' });
    else {
      if (!job.closed) facts.push({ type: 'closed', as: 'cancelled' });
      lines.push({ say: 'cancelled' });
    }
    ends = true;
  } else if (ended && signed && !finished && (find('move') || find('when') || find('accept'))) {
    // They had cancelled, and now they want it again: with the same price, and another day.
    const when = find('when');
    if (visit) facts.push({ type: 'leave', why: 'move' });
    facts.push(...back, { type: 'other_times', from: when?.from, weekday: when?.weekday, exact: when?.exact });
  } else if (find('move') || (find('when') && visit?.ref)) {
    if (visit && !early) return person('late_change');
    if (visit) {
      const when = find('when');
      facts.push({ type: 'leave', why: 'move' }, { type: 'other_times', from: when?.from, weekday: when?.weekday, exact: when?.exact });
      lines.push({ say: 'moving' });
    } else if (signed) facts.push({ type: 'other_times' });
  } else if (find('when') && signed && !visit) {
    const when = find('when');
    if (when?.from === undefined && when?.weekday === undefined && slots.length > 0) lines.push({ say: 'which_day' });
    else facts.push({ type: 'other_times', from: when?.from, weekday: when?.weekday, exact: when?.exact });
  }

  const slot = find('slot');
  if (slot && signed) {
    const chosen = slots.find(({ start }) => start === slot.start);
    // They may answer days later. The crews leave early, so today is already late.
    const late = daysBetween(now, slot.start, state.company.timeZone) < 1;
    if (visit) lines.push(...standing());
    else if (chosen && !late && !ended) facts.push({ type: 'chose', slot: chosen });
    else if (chosen && !finished) facts.push(...back, { type: 'other_times', from: late ? undefined : slot.start, exact: true });
  }

  const discount = find('discount');
  if (discount) {
    const { discountLimit } = state.rules;
    const { amount } = discount;
    // If they say an amount, the percent is worked out here: the AI does not do sums.
    const percent = amount !== undefined && quote?.total ? Math.max(0, Math.ceil((1 - amount / quote.total) * 100)) : discount.percent;
    if (!quote || quote.sent === undefined) lines.push({ say: 'discount_later' });
    else if (signed) return person('asked');
    else if (job.open.some(({ kind }) => kind === 'discount')) lines.push({ say: 'asking_discount' });
    else if (percent !== undefined && percent > 0 && percent <= discountLimit && quote.off < percent) {
      facts.push(...back, { type: 'quoted', version: quote.version + 1, lines: quote.lines, off: percent, total: sum(quote.lines, percent), approved: false });
    } else {
      facts.push(...aside);
      decisions.push({ kind: 'discount', by: 'sales', version: quote.version, percent, amount });
      lines.push({ say: 'asking_discount' });
    }
  }

  const accept = find('accept');
  if (accept && quote && !signed && !discount) {
    if (quote.sent === undefined) lines.push({ say: 'still_checking' });
    else if (accept.version !== undefined && accept.version !== quote.version) {
      lines.push({ say: 'quote_again', version: quote.version });
      card = { kind: 'quote', version: quote.version };
    } else {
      // "Actually yes, let's do it", after saying no.
      facts.push(...back);
      if (quote.until !== undefined && now > quote.until) {
        facts.push({ type: 'expired', version: quote.version });
        lines.push({ say: 'expired' });
      } else facts.push({ type: 'accepted', version: quote.version });
    }
  }

  if (find('decline') && !accept) {
    if (signed) lines.push(...standing());
    else {
      facts.push({ type: 'closed', as: 'declined' });
      lines.push({ say: 'declined' });
      ends = true;
    }
  }

  if (find('lines') && quote) {
    if (quote.sent === undefined) lines.push({ say: 'still_checking' });
    else {
      lines.push({ say: 'lines' });
      card = { kind: 'quote', version: quote.version };
    }
  }
  if (find('visit')) lines.push(visit && !finished ? theirDate() : { say: 'topic', id: 'hours' });
  if (find('news')) {
    if (quote && quote.sent === undefined) lines.push({ say: 'still_checking' });
    else if (job.open.length > 0) lines.push({ say: 'still_asking' });
    else if (quote && !signed && !ended) {
      lines.push({ say: 'lines' });
      card = { kind: 'quote', version: quote.version };
    } else lines.push(...standing());
  }
  if (find('paid')) {
    if (job.paid === undefined) return person('says_paid');
    if (!lines.length) lines.push({ say: 'welcome' });
  }
  if (find('later')) lines.push({ say: 'later', until: quote?.sent !== undefined && !signed ? quote.until : undefined, pay: owed ? true : undefined });

  if (find('unclear')) lines.push({ say: 'unclear' });
  // They stopped answering before the quote, and now they are back: it goes on from there.
  const unfinished = ended && !quote && !isEmpty(job.want) && !ends && decisions.length === 0;
  if (unfinished) facts.push(...back);
  else if (ends || ended) {
    if (lines.length === 0 && find('thanks')) lines.push({ say: 'welcome' });
    if (lines.length === 0 && (find('fine') || (finished && find('accept')))) lines.push({ say: 'fine' });
    // Anybody else who comes back is asked what they need.
    if (facts.length === 0 && (lines.length === 0 || find('unclear'))) {
      const open = standing();
      lines.push(...(find('told') ? [{ say: 'noted' } as const] : []), ...(open.length > 0 ? open : [{ say: 'how_can_i_help' } as const]));
    }
    return { facts, decisions, lines, card };
  }

  // Everything is answered. What is still missing for the quote goes at the end of the same message, unless they asked for time.
  const what = quote || (find('later') && job.asked !== null) ? null : question(job, state.company);
  if (what) {
    const first = isEmpty(job.want) && !asks.some(({ k }) => k === 'topic' || k === 'unclear');
    lines.push(first && what === 'work' ? { say: 'how_can_i_help' } : { say: 'ask', what, want: job.want, again: job.asked === what });
  }
  if (find('unclear')) lines.push(...standing());
  if (lines.length > 0 || facts.length > 0 || !quote) return { facts, decisions, lines, card };

  // Nothing asks for an answer, and nobody who writes is left without one.
  if (find('thanks')) {
    // "Ok, thanks" may be a yes or only good manners, so it is asked again and never guessed.
    lines.push({ say: 'welcome' }, ...standing().filter(({ say }) => say === 'go_ahead' || say === 'which_day'));
  } else if (find('fine')) lines.push({ say: 'fine' });
  else lines.push(...(find('hello') ? [{ say: 'hello' } as const] : find('told') ? [{ say: 'noted' } as const] : []), ...standing());
  if (lines.length === 0) lines.push({ say: 'fine' });
  return { facts, decisions, lines, card };
}

/** After asking for silence, none of these needs an answer. */
const SILENT = new Set<Ask['k']>(['fine', 'thanks', 'later', 'unclear', 'decline', 'cancel', 'stop', 'told', 'trick']);

/** What can be answered to each decision. Anything else is ignored: nobody approves a quote that has no price. */
const CHOICES: Record<DecisionKind, readonly Settlement['how'][]> = {
  quote: ['approve', 'change', 'refuse', 'take'],
  price: ['change', 'refuse', 'take'],
  discount: ['change', 'refuse', 'take'],
  answer: ['answer', 'take'],
  note: ['seen', 'take'],
  person: ['take', 'let'],
  done: ['done', 'not_yet'],
};

/** Nobody lets an agent write to somebody who asked for silence. */
export const choicesOf = ({ kind, why }: Pick<Decision, 'kind' | 'why'>): readonly Settlement['how'][] => (why === 'opted_out' ? ['take'] : CHOICES[kind]);

/** What follows from the answer of the owner. */
export function afterSettling(job: Job, decision: Decision, settlement: Settlement, now: Ms): { facts: Fact[]; own?: string; lines: Line[] } {
  const { quote } = job;
  switch (settlement.how) {
    case 'change': {
      if (!quote) return { facts: [], lines: [] };
      const lines = quote.lines.map((line, index) => ({ ...line, cents: settlement.prices?.[index] ?? line.cents }));
      const off = settlement.off ?? quote.off;
      const total = sum(lines, off);
      return { facts: [{ type: 'quoted', version: quote.version + 1, lines, off, total, approved: total !== null }], lines: [] };
    }
    case 'refuse':
      return decision.kind === 'discount' ? { facts: [], lines: [{ say: 'no_discount' }] } : { facts: [{ type: 'hold', on: true }], lines: [] };
    case 'take':
      return { facts: [{ type: 'hold', on: true }], lines: [] };
    case 'answer':
      return { facts: [], own: settlement.text, lines: [] };
    case 'done':
      return { facts: [{ type: 'work_done' }], lines: [] };
    case 'not_yet':
      return { facts: [{ type: 'work_not_done', next: now + DAY }], lines: [] };
    default:
      return { facts: [], lines: [] };
  }
}

/** The first quote, or the one that takes the place of the last. */
export function writeQuote(job: Job, state: State): Fact {
  const lines = quoteLines(job.want, state.company);
  const version = job.log.reduce((last, event) => (event.type === 'quoted' ? Math.max(last, event.version) : last), 0) + 1;
  return { type: 'quoted', version, lines, off: 0, total: sum(lines), approved: false };
}
