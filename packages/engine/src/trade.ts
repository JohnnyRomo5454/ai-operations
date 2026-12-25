import type { Company, Item, Lang, QuoteLine, Want } from './types.ts';

/** What a job needs and what it costs, from the price list of the company. No AI takes part here. */

export const nothing = (): Want => ({ items: [], flags: {}, other: [], vague: false });
export const isEmpty = (want: Want): boolean => want.items.length === 0 && want.other.length === 0 && !want.vague;

/** Adds what a new message says. The last thing they say about a room is the one that counts, and zero takes it out. */
export function add(before: Want, more: Want): Want {
  const items = before.items.map((item) => ({ ...item }));
  for (const { id, qty } of more.items) {
    const same = items.find((item) => item.id === id);
    if (!same) items.push({ id, qty });
    else if (qty !== null) same.qty = qty;
  }
  const kept = items.filter((item) => item.qty !== 0);
  const other = [...before.other, ...more.other.filter((text) => !before.other.some((known) => known.en.toLowerCase() === text.en.toLowerCase()))];
  return { items: kept, flags: { ...before.flags, ...more.flags }, other, vague: (before.vague || more.vague) && kept.length === 0 && other.length === 0 };
}

export const itemOf = (company: Company, id: string): Item | undefined => company.items.find((item) => item.id === id);

/** The next thing to ask before there can be a price. Null when nothing is missing. */
export function missing(want: Want, company: Company): string | null {
  if (want.items.length === 0 && want.other.length === 0) return want.vague ? 'rooms' : 'work';
  const many = want.items.find((item) => item.qty === null);
  if (many) return `many:${many.id}`;
  for (const { id } of want.items) for (const flag of itemOf(company, id)?.asks ?? []) if (want.flags[flag] === undefined) return flag;
  return null;
}

/** How many of the things that they want can have this extra: three bedrooms and a kitchen have four ceilings. */
const having = (want: Want, company: Company, flag: string): number =>
  want.items.reduce((total, { id, qty }) => {
    const item = itemOf(company, id);
    return total + (item?.asks?.includes(flag) || item?.takes?.includes(flag) ? (qty ?? 0) : 0);
  }, 0);

/** More than this is not a job of the price list: a person has to look at it. */
const MOST: Record<Item['unit'], number> = { each: 40, sqft: 4_000, ft: 1_500 };

/** The lines of the quote, in the order of the price list. What the list does not have stays without a price. */
export function quoteLines(want: Want, company: Company): QuoteLine[] {
  const lines: QuoteLine[] = [];
  for (const item of company.items) {
    const qty = item.extra ? (want.flags[item.extra] ? having(want, company, item.extra) : 0) : (want.items.find(({ id }) => id === item.id)?.qty ?? 0);
    if (qty > 0) lines.push({ item: item.id, name: item.line, qty, unit: item.unit, cents: qty > MOST[item.unit] ? null : item.cents });
  }
  for (const name of want.other) lines.push({ item: null, name, qty: 1, unit: 'each', cents: null });
  return lines;
}

/** Work days that the crew needs. What is not in the list counts as one day. */
export function workDays(want: Want, company: Company): number {
  let hours = want.other.length * (company.close - company.open);
  for (const line of quoteLines({ ...want, other: [] }, company)) hours += line.qty * (itemOf(company, line.item ?? '')?.hours ?? 0);
  return Math.min(60, Math.max(1, Math.ceil(hours / (company.close - company.open))));
}

const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const joined = (parts: string[], lang: Lang): string => {
  const last = parts.at(-1) ?? '';
  if (parts.length < 2) return last;
  // "y" becomes "e" before the sound of an i: "pintura e impermeabilización".
  const and = lang === 'en' ? 'and' : /^h?i(?!e)/i.test(last) ? 'e' : 'y';
  return `${parts.slice(0, -1).join(', ')} ${and} ${last}`;
};

/** "3 bedrooms and 1 kitchen, with ceilings". */
export function describe(want: Want, company: Company, lang: Lang): string {
  const parts = want.items.map(({ id, qty }) => {
    const item = itemOf(company, id);
    if (!item) return id;
    const [one, many] = item.name[lang];
    return qty === null ? many : `${qty} ${item.unit === 'each' ? '' : item.unit === 'sqft' ? (lang === 'en' ? 'sq ft of ' : 'pies² de ') : lang === 'en' ? 'ft of ' : 'pies de '}${qty === 1 ? one : many}`;
  });
  const what = joined([...parts, ...want.other.map((name) => (parts.length > 0 ? lower(name[lang]) : name[lang]))], lang);
  const extras = Object.entries(want.flags).flatMap(([flag, yes]) => (yes && having(want, company, flag) > 0 ? [company.questions[flag]?.yes?.[lang] ?? ''] : []));
  return [what, ...extras.filter(Boolean)].join(', ');
}
