import { emptyState, moment, nothing, type Job, type Reading } from '@operations/engine';
import { makeReader } from '@operations/assistant';
import { larkmere } from '../../../companies/larkmere.ts';
import { larkmereWords } from '../../../companies/larkmere.words.ts';

const ZONE = larkmere.timeZone;
/** Tuesday, January 5, 2027, 10:00. */
export const NOW = moment(ZONE, 2027, 1, 5, 10);
const day = (d: number): { start: number; end: number } => ({ start: moment(ZONE, 2027, 1, d, 8), end: moment(ZONE, 2027, 1, d, 17) });
/** Wednesday 6, Friday 8 and Saturday 9. */
export const SLOTS = [day(6), day(8), day(9)];

const base: Job = {
  id: 'J-1', n: 1, at: NOW, changed: NOW, lang: 'en', phone: '555-0142', want: nothing(), messages: [], unread: [], heard: NOW, met: true, asks: [], asked: null, misses: 0,
  open: [], settled: [], slots: [], hold: false, nudges: 0, log: [],
};
const quote = { version: 1, at: NOW, lines: [], off: 0, total: 168_000, approved: true };
const three = { ...nothing(), items: [{ id: 'bedroom', qty: 3 }] };
/** Where the conversation is when the message arrives. */
export const PLACES: Record<string, Partial<Job>> = {
  new: { met: false },
  work: { asked: 'work' },
  ceilings: { want: three, asked: 'ceilings' },
  cabinets: { want: { ...nothing(), items: [{ id: 'cabinet', qty: null }] }, asked: 'many:cabinet' },
  deck: { want: { ...nothing(), items: [{ id: 'deck', qty: null }] }, asked: 'many:deck' },
  contact: { want: { ...three, flags: { ceilings: true } }, asked: 'contact' },
  name: { want: { ...three, flags: { ceilings: true } }, address: '48 Alder Street', asked: 'name' },
  address: { want: { ...three, flags: { ceilings: true } }, name: 'Dana Whitfield', asked: 'address' },
  checking: { want: { ...three, flags: { ceilings: true } }, name: 'Dana', address: '48 Alder Street', quote: { ...quote, approved: false } },
  quoted: { want: { ...three, flags: { ceilings: true } }, name: 'Dana', address: '48 Alder Street', quote: { ...quote, sent: NOW } },
  many: { want: { ...nothing(), items: [{ id: 'bedroom', qty: 3 }, { id: 'living', qty: 1 }, { id: 'kitchen', qty: 1 }, { id: 'bathroom', qty: 2 }], flags: { ceilings: true } }, name: 'Dana', address: '48 Alder Street', quote: { ...quote, sent: NOW } },
  days: { want: { ...three, flags: { ceilings: true } }, name: 'Dana', address: '48 Alder Street', quote: { ...quote, sent: NOW, accepted: NOW }, slots: SLOTS },
  booked: { want: { ...three, flags: { ceilings: true } }, name: 'Dana', address: '48 Alder Street', quote: { ...quote, sent: NOW, accepted: NOW }, visit: { slot: day(12), at: NOW, ref: 'CAL-1' } },
  done: { want: { ...three, flags: { ceilings: true } }, name: 'Dana', address: '48 Alder Street', quote: { ...quote, sent: NOW, accepted: NOW }, visit: { slot: day(2), at: NOW, ref: 'CAL-1' }, done: NOW, invoice: { number: 2001, total: 168_000, at: NOW, ref: 'PAY-1', sent: NOW } },
};

const reader = makeReader(larkmereWords);
const state = emptyState(larkmere);

export function reading(place: string, text: string): Reading {
  const job: Job = { ...base, ...PLACES[place] };
  return reader({ company: larkmere, topics: state.topics, job, fresh: [{ id: 'm', at: NOW, from: 'customer', text }], now: NOW }) as Reading;
}

/** A reading in one line, to compare it at a glance. */
export function short({ name, address, want, asks }: Reading): string {
  const parts: string[] = [];
  if (want) {
    for (const { id, qty } of want.items) parts.push(`${id}:${qty ?? '?'}`);
    for (const [flag, yes] of Object.entries(want.flags)) parts.push(`${flag}${yes ? '+' : '-'}`);
    for (const other of want.other) parts.push(`(${other.en})`);
    if (want.vague) parts.push('whole');
  }
  if (name) parts.push(`name=${name}`);
  if (address) parts.push(`at=${address}`);
  for (const ask of asks) {
    if (ask.k === 'topic') parts.push(`?${ask.id.startsWith('own-') ? 'learned' : ask.id}`);
    else if (ask.k === 'unknown') parts.push('?unknown');
    else if (ask.k === 'note') parts.push('note');
    else if (ask.k === 'person') parts.push(`person:${ask.why}`);
    else if (ask.k === 'discount') parts.push(`discount${ask.percent ? `:${ask.percent}%` : ask.amount ? `:$${ask.amount / 100}` : ''}`);
    else if (ask.k === 'slot') parts.push(`slot:${SLOTS.findIndex(({ start }) => start === ask.start) + 1}`);
    else if (ask.k === 'when') parts.push(`when${ask.weekday === undefined ? '' : `:${ask.weekday}`}${ask.from === undefined ? '' : `>${new Date(ask.from).toISOString().slice(5, 10)}`}`);
    else parts.push(ask.k);
  }
  return parts.join(' ');
}
