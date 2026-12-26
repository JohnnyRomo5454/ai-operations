import { dayAt, local } from './zone.ts';
import type { Company, Ms, Slot } from './types.ts';

/** A crew that is taken for some days. */
export type Booked = { crew: number; slot: Slot };

/** The first crew that has all those days free. */
export function freeCrew(slot: Slot, booked: readonly Booked[], crews: number): number | null {
  for (let crew = 0; crew < crews; crew++) if (!booked.some((other) => other.crew === crew && other.slot.start < slot.end && slot.start < other.slot.end)) return crew;
  return null;
}

/** The first days, from one on, when a crew can start and finish. With a day of the week, those; if there is none, the closest ones. */
export function freeSlots(company: Company, booked: readonly Booked[], { days, from, weekday }: { days: number; from: Ms; weekday?: number }): Slot[] {
  const zone = company.timeZone;
  const found: Slot[] = [];
  const other: Slot[] = [];
  // At most in the next three months.
  for (let day = 0; day < 90 && found.length < 3; day++) {
    const start = dayAt(from, zone, day, company.open);
    if (!company.days.includes(local(start, zone).weekday)) continue;
    const slot = { start, end: lastHour(company, start, days) };
    if (freeCrew(slot, booked, company.crews) === null) continue;
    if (weekday === undefined || local(start, zone).weekday === weekday) found.push(slot);
    else if (other.length < 3) other.push(slot);
  }
  return found.length > 0 ? found : other;
}

/** When a job of some days ends. The days when nobody works do not count. */
function lastHour(company: Company, start: Ms, days: number): Ms {
  let left = days - 1;
  let day = 0;
  while (left > 0) {
    day += 1;
    if (company.days.includes(local(dayAt(start, company.timeZone, day, 12), company.timeZone).weekday)) left -= 1;
  }
  return dayAt(start, company.timeZone, day, company.close);
}
