import { LATE } from './rules.ts';
import { question } from './next.ts';
import { isEmpty, quoteLines } from './trade.ts';
import { sum } from './money.ts';
import { DAY } from './zone.ts';
import type { Ask, Card, Decision, DecisionKind, Fact, Job, Line, Ms, PersonWhy, Reading, Settlement, State } from './types.ts';

/** A decision that is not written yet: the engine gives it its name and its hour. */
export type Asked = { kind: DecisionKind } & Pick<Decision, 'by' | 'version' | 'why' | 'question' | 'percent' | 'amount'>;
export type Answer = { facts: Fact[]; decisions: Asked[]; lines: Line[]; card?: Card };

/**
 * What the reading of the AI becomes before it is written down. A model can say anything, so here it is made to fit what
 * the job allows: nothing learned is told as such, and more work after a signed quote goes to a person.
 */
export function settleReading(job: Job, reading: Reading): Reading {
  const asks = [...reading.asks];
  let { want } = reading;
  if (want && job.quote?.accepted !== undefined && !job.closed && !isEmpty({ ...want, vague: false })) {
    want = undefined;
    if (!asks.some(({ k }) => k === 'person')) asks.push({ k: 'person', why: 'more_work' });
  }
  const learned = Boolean(want && (!isEmpty(want) || Object.keys(want.flags).length > 0)) || Boolean(reading.name) || Boolean(reading.address);
  if (!learned && asks.length === 0) asks.push({ k: 'unclear' });
  return { ...reading, want, asks: learned ? asks.filter(({ k }) => k !== 'unclear') : asks };
}

/** Answers everything that the last messages ask, in one message. It decides with the rules, and never with words of the customer. */
export function respond(job: Job, state: State, now: Ms): Answer {
  const facts: Fact[] = [];
  const decisions: Asked[] = [];
  const lines: Line[] = [];
  let card: Card | undefined;
  const { asks, quote, visit, slots } = job;
  const find = <K extends Ask['k']>(k: K): Extract<Ask, { k: K }> | undefined => asks.find((ask): ask is Extract<Ask, { k: K }> => ask.k === k);
  const person = (why: PersonWhy): Answer => {
    decisions.push({ kind: 'person', by: 'desk', why });
    lines.push({ say: 'person', why });
    return { facts: job.closed ? [{ type: 'reopened' }] : [], decisions, lines };
  };

  // Who asks for silence gets silence, whatever else the message says.
  if (find('stop')) return { facts: [{ type: 'closed', as: 'stopped' }], decisions, lines: [{ say: 'stopped' }] };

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
    if (job.closed) facts.push({ type: 'reopened' });
  }

  const early = visit?.ref !== undefined && visit.slot.start - now > LATE && job.done === undefined;
  const signed = quote?.accepted !== undefined;
  /** A date is only told as such when the calendar has it. */
  const theirDate = (): Line => (visit?.ref === undefined ? { say: 'service_down', service: 'calendar' } : { say: 'visit', slot: visit.slot });
  let ends = false;

  if (find('cancel')) {
    if (visit && !early) return person('late_change');
    if (visit) facts.push({ type: 'leave', why: 'cancel' });
    else {
      facts.push({ type: 'closed', as: 'cancelled' });
      lines.push({ say: 'cancelled' });
    }
    ends = true;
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
    if (visit) lines.push(theirDate());
    else if (chosen) facts.push({ type: 'chose', slot: chosen });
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
      facts.push({ type: 'quoted', version: quote.version + 1, lines: quote.lines, off: percent, total: sum(quote.lines, percent), approved: false });
    } else {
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
    } else if (quote.until !== undefined && now > quote.until) {
      facts.push({ type: 'expired', version: quote.version });
      lines.push({ say: 'expired' });
    } else facts.push({ type: 'accepted', version: quote.version });
  }

  if (find('decline') && !accept) {
    if (signed && !visit && slots.length > 0) lines.push({ say: 'which_day' });
    else if (!signed) {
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
  if (find('visit')) lines.push(visit ? theirDate() : { say: 'topic', id: 'hours' });
  if (find('news')) lines.push(quote && quote.sent === undefined ? { say: 'still_checking' } : job.open.length > 0 ? { say: 'still_asking' } : { say: 'fine' });
  if (find('paid')) {
    if (job.invoice && job.paid === undefined) return person('says_paid');
    if (!lines.length) lines.push({ say: 'welcome' });
  }
  if (find('later')) lines.push({ say: 'later', until: quote?.sent !== undefined && !signed ? quote.until : undefined, pay: owed ? true : undefined });

  if (ends || job.closed) {
    if (lines.length === 0 && find('thanks')) lines.push({ say: 'welcome' });
    if (lines.length === 0 && job.closed && (find('hello') || find('fine'))) lines.push({ say: 'fine' });
    if (job.closed && find('unclear')) return person('unclear');
    return { facts, decisions, lines, card };
  }

  // Everything is answered. What is still missing for the quote goes at the end of the same message.
  const what = quote || decisions.length > 0 ? null : question(job, state.company);
  if (find('unclear')) lines.push({ say: 'unclear' });
  if (what) {
    const first = isEmpty(job.want) && !asks.some(({ k }) => k === 'topic' || k === 'unclear');
    lines.push(first && what === 'work' ? { say: 'how_can_i_help' } : { say: 'ask', what, want: job.want, again: job.asked === what });
  }
  // What they still have to answer. "Ok, thanks" may be a yes or only good manners, so it is asked again and never guessed.
  const pending: Line[] = what ? [] : slots.length > 0 ? [{ say: 'which_day' }] : quote?.sent !== undefined && !signed ? [{ say: 'go_ahead' }] : [];
  if (find('unclear')) lines.push(...pending);
  if (lines.length === 0 && facts.length === 0 && find('thanks')) lines.push({ say: 'welcome' }, ...pending);
  if (lines.length === 0 && facts.length === 0 && find('hello')) lines.push(quote ? { say: 'fine' } : { say: 'how_can_i_help' });
  if (lines.length === 0 && facts.length === 0 && find('fine')) lines.push({ say: 'fine' });
  return { facts, decisions, lines, card };
}

/** What can be answered to each decision. Anything else is ignored: nobody approves a quote that has no price. */
export const CHOICES: Record<DecisionKind, readonly Settlement['how'][]> = {
  quote: ['approve', 'change', 'refuse', 'take'],
  price: ['change', 'refuse', 'take'],
  discount: ['change', 'refuse', 'take'],
  answer: ['answer', 'take'],
  person: ['take', 'let'],
  done: ['done', 'not_yet'],
};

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
