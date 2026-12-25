import type { Cents, QuoteLine } from './types.ts';

/** The only place where money is multiplied, added or rounded. */
export const lineTotal = (line: QuoteLine): Cents | null => (line.cents === null ? null : Math.round(line.cents * line.qty));

export function sum(lines: readonly QuoteLine[], off = 0): Cents | null {
  let total = 0;
  for (const line of lines) {
    const cents = lineTotal(line);
    if (cents === null) return null;
    total += cents;
  }
  return total - Math.round((total * off) / 100);
}

/** "$1,680.00". The same in both languages, and the same in every browser. */
export function money(cents: Cents): string {
  const whole = Math.trunc(Math.abs(cents) / 100).toString().replace(/\B(?=(\d{3})+$)/g, ',');
  return `${cents < 0 ? '-' : ''}$${whole}.${(Math.abs(cents) % 100).toString().padStart(2, '0')}`;
}

/** What a person types in a box for money: "1,250", "$ 980.5". Null when it is not an amount. */
export function readMoney(text: string): Cents | null {
  const clean = text.replace(/[\s$]/g, '');
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean.replaceAll(',', '')) * 100);
  return Number.isSafeInteger(cents) && cents <= 100_000_000 ? cents : null;
}
