import { DAY, HOUR, local, moment } from './zone.ts';
import type { AgentId, Company, Ms, Quote, Rules } from './types.ts';

/** Every step that the system can take in a job. */
export type Act =
  | 'read' | 'respond' | 'ask'
  | 'write_quote' | 'ask_quote' | 'ask_price' | 'send_quote'
  | 'find_times' | 'book' | 'unbook' | 'remind_visit' | 'ask_done'
  | 'make_invoice' | 'create_invoice' | 'receipt' | 'ask_unpaid'
  | 'nudge' | 'say_sorry' | 'give_up' | 'deliver';

/**
 * What each agent may do. The loop asks here before every step: an agent cannot do the work of another one, whatever the AI
 * understood and whatever a customer wrote.
 */
const MAY: Record<AgentId, readonly Act[]> = {
  desk: ['read', 'respond', 'ask', 'nudge', 'say_sorry', 'give_up', 'deliver'],
  sales: ['write_quote', 'ask_quote', 'ask_price', 'send_quote', 'nudge', 'give_up', 'deliver'],
  scheduling: ['find_times', 'book', 'unbook', 'remind_visit', 'ask_done', 'nudge', 'say_sorry', 'give_up', 'deliver'],
  billing: ['make_invoice', 'create_invoice', 'receipt', 'ask_unpaid', 'nudge', 'deliver'],
};
export const may = (agent: AgentId, act: Act): boolean => MAY[agent].includes(act);
export const AGENTS = Object.keys(MAY) as AgentId[];

/** A person has to see this quote before the customer does. */
export const needsOwner = (quote: Quote, rules: Rules): boolean =>
  !quote.approved && (quote.total === null || quote.total > rules.quoteLimit || quote.off > rules.discountLimit);

/** They may write three messages in a row: the assistant waits a moment, and answers all of them once. */
export const SETTLE: Ms = 1_500;
/** A step that fails is tried again after these waits. Then the service is given for lost, and only one step at a time tries it. */
export const RETRY: readonly Ms[] = [2_000, 8_000];
export const PROBE: readonly Ms[] = [30_000, 60_000, 120_000, 300_000];
/** A visit can be moved or cancelled without a person until this long before. */
export const LATE: Ms = DAY;
/** After the last message without an answer, the job ends. */
export const GIVE_UP: Ms = 5 * DAY;
export const INVOICE_WAIT: Ms = 3 * DAY;
export const LATER: Ms = 2 * DAY;
/** The same decision is told again this many times, and then it only waits in the screen. */
export const REMINDERS = 2;

/** The first moment, from this one on, when an agent may start a conversation. */
export function awake(at: Ms, rules: Rules, company: Company): Ms {
  const { y, m, d, h, mi } = local(at, company.timeZone);
  const { quietFrom, quietTo } = rules;
  if (h >= quietFrom) return moment(company.timeZone, y, m, d + 1, quietTo, mi % 30);
  if (h < quietTo) return moment(company.timeZone, y, m, d, quietTo, mi % 30);
  return at;
}

export const followUpAt = (since: Ms, wait: Ms, rules: Rules, company: Company): Ms => awake(since + wait, rules, company);
export const hours = (count: number): Ms => count * HOUR;
