import type { Ms } from './types.ts';

/** A moment as the clock on the wall of the company shows it. */
export type Local = { y: number; m: number; d: number; h: number; mi: number; weekday: number };

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const formats = new Map<string, Intl.DateTimeFormat>();
function format(zone: string): Intl.DateTimeFormat {
  let found = formats.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    formats.set(zone, found);
  }
  return found;
}

export function local(at: Ms, zone: string): Local {
  const part: Record<string, number> = {};
  for (const { type, value } of format(zone).formatToParts(at)) if (type !== 'literal') part[type] = Number(value);
  const { year: y = 0, month: m = 0, day: d = 0, hour: h = 0, minute: mi = 0 } = part;
  return { y, m, d, h, mi, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** The moment when that clock shows this. Days and hours can overflow: day 32 is the first of the next month. */
export function moment(zone: string, y: number, m: number, d: number, h = 0, mi = 0): Ms {
  const wanted = Date.UTC(y, m - 1, d, h, mi);
  let at = wanted;
  // Twice, because the difference with UTC can change between the first guess and the right moment.
  for (let i = 0; i < 2; i++) {
    const seen = local(at, zone);
    at += wanted - Date.UTC(seen.y, seen.m - 1, seen.d, seen.h, seen.mi);
  }
  return at;
}

/** The same day, or some days later, at this hour. */
export function dayAt(at: Ms, zone: string, days: number, h: number, mi = 0): Ms {
  const { y, m, d } = local(at, zone);
  return moment(zone, y, m, d + days, h, mi);
}

export const sameDay = (a: Ms, b: Ms, zone: string): boolean => {
  const x = local(a, zone);
  const z = local(b, zone);
  return x.y === z.y && x.m === z.m && x.d === z.d;
};

/** Days on the calendar between two moments: from 11 pm to 1 am there is one. */
export const daysBetween = (from: Ms, to: Ms, zone: string): number => {
  const a = local(from, zone);
  const b = local(to, zone);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / DAY);
};
