import { DAY, dayAt, local, moment, type Lang, type Ms } from '@operations/engine';

const WEEKDAYS: Record<Lang, readonly string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
};
const MONTHS: Record<Lang, readonly string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};

/** "Tuesday, January 5" and "martes 5 de enero". Written here because each browser does it in its own way. */
export function longDate(at: Ms, zone: string, lang: Lang): string {
  const { d, m, weekday } = local(at, zone);
  return lang === 'en' ? `${WEEKDAYS.en[weekday]}, ${MONTHS.en[m - 1]} ${d}` : `${WEEKDAYS.es[weekday]} ${d} de ${MONTHS.es[m - 1]}`;
}
/** "Tue, Jan 5" and "mar 5 ene". */
export function shortDate(at: Ms, zone: string, lang: Lang): string {
  const { d, m, weekday } = local(at, zone);
  const day = (WEEKDAYS[lang][weekday] ?? '').slice(0, 3);
  const month = (MONTHS[lang][m - 1] ?? '').slice(0, 3);
  return lang === 'en' ? `${day}, ${month} ${d}` : `${day} ${d} ${month}`;
}
/** "May 25, 2023" and "25 may 2023", for what happened long ago. */
export function oldDate(at: Ms, zone: string, lang: Lang): string {
  const { d, m, y } = local(at, zone);
  const month = (MONTHS[lang][m - 1] ?? '').slice(0, 3);
  return lang === 'en' ? `${month} ${d}, ${y}` : `${d} ${month} ${y}`;
}
export const dayAndMonth = (at: Ms, zone: string, lang: Lang): string => {
  const { d, m } = local(at, zone);
  return lang === 'en' ? `${MONTHS.en[m - 1]} ${d}` : `${d} de ${MONTHS.es[m - 1]}`;
};
export const weekdayName = (at: Ms, zone: string, lang: Lang): string => WEEKDAYS[lang][local(at, zone).weekday] ?? '';

/** "8:00 AM" and "8:00 a. m.", with a space that does not let the line break in the middle. */
export function clock(at: Ms, zone: string, lang: Lang): string {
  const { h, mi } = local(at, zone);
  const half = lang === 'en' ? (h < 12 ? 'AM' : 'PM') : h < 12 ? 'a.\u00a0m.' : 'p.\u00a0m.';
  return `${h % 12 || 12}:${String(mi).padStart(2, '0')}\u00a0${half}`;
}

/** "at 1:00 PM" and "a la 1:00 p. m.": in Spanish, one o'clock is singular. */
export function atHour(at: Ms, zone: string, lang: Lang): string {
  if (lang === 'en') return `at ${clock(at, zone, lang)}`;
  return `${local(at, zone).h % 12 === 1 ? 'a la' : 'a las'} ${clock(at, zone, lang)}`;
}

const DAY_WORDS: readonly RegExp[] = [/\bsun(?:day)?s?\b|\bdomingos?\b/, /\bmon(?:day)?s?\b|\blunes\b/, /\btues?(?:day)?s?\b|\bmartes\b/, /\bweds?\b|\bwednesdays?\b|\bmiercoles\b/, /\bthu(?:rs?)?(?:day)?s?\b|\bjueves\b/, /\bfri(?:day)?s?\b|\bviernes\b/, /\bsat(?:urday)?s?\b|\bsabados?\b/];
const MONTH_WORDS = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)\b/;
const MONTH_KEYS = ['jan|ene', 'feb', 'mar', 'apr|abr', 'may', 'jun', 'jul', 'aug|ago', 'sep|set', 'oct', 'nov', 'dec|dic'];

/** A day in what they wrote. `at` is the start of that day, `exact` if they named it; with only a weekday, any week is good. */
export function dateIn(plain: string, now: Ms, zone: string): { at?: Ms; weekday?: number; exact?: boolean } | null {
  const today = local(now, zone);
  const text = plain.replace(/\b(?:por|en|de|a) la manana\b/g, ' ').replace(/\bmar\b(?! \d)/g, ' ');
  const after = (days: number): Ms => dayAt(now, zone, days, 0);

  const month = MONTH_WORDS.exec(text);
  // "May" is also a verb: it is a month when it has a number beside it.
  if (month && (month[0] !== 'may' || /\bmay \d|\d(?:st|nd|rd|th)? (?:of )?may\b|\bin may\b/.test(text))) {
    const m = MONTH_KEYS.findIndex((keys) => new RegExp(`^(?:${keys})`).test(month[0])) + 1;
    const near = text.slice(Math.max(0, month.index - 12), month.index + month[0].length + 8);
    const said = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(near)?.[1];
    const day = Number(said ?? 1);
    if (m > 0 && day >= 1 && day <= 31) {
      const at = moment(zone, today.y, m, day);
      return { at: at < now - DAY ? moment(zone, today.y + 1, m, day) : at, exact: said !== undefined };
    }
  }
  if (/\bday after tomorrow\b|\bpasado manana\b/.test(text)) return { at: after(2), exact: true };
  if (/\btomorrow\b|\bmanana\b/.test(text)) return { at: after(1), exact: true };
  if (/\btoday\b|\bhoy\b/.test(text)) return { at: after(0), exact: true };

  const weekday = DAY_WORDS.findIndex((rule) => rule.test(text));
  const nextMonday = ((8 - today.weekday) % 7) || 7;
  if (/\bnext week\b|\b(?:the )?(?:week after|following week)\b|\b(?:la )?(?:proxima|otra|siguiente) semana\b|\bsemana (?:que viene|proxima|siguiente)\b/.test(text)) return { at: after(nextMonday), ...(weekday < 0 ? {} : { weekday }) };
  const weeks = /\bin (?:about )?(two|three|four|2|3|4|a couple of) weeks\b|\ben (dos|tres|cuatro|2|3|4) semanas\b/.exec(text);
  if (weeks) return { at: after({ two: 2, dos: 2, '2': 2, 'a couple of': 2, three: 3, tres: 3, '3': 3 }[weeks[1] ?? weeks[2] ?? ''] === 3 ? 21 : (weeks[1] ?? weeks[2] ?? '').match(/four|cuatro|4/) ? 28 : 14) };
  if (/\bnext month\b|\b(?:el )?(?:proximo|siguiente|otro) mes\b|\bmes que viene\b/.test(text)) return { at: moment(zone, today.y, today.m + 1, 1) };
  if (weekday >= 0) return { weekday };
  if (/\bweekend\b|\bfin(?:es)? de semana\b/.test(text)) return { weekday: 6 };

  const day = /\b(?:the|el|del|al|dia|after|before) (\d{1,2})(?:st|nd|rd|th)?\b(?! ?(?:pm|am|a\. ?m|p\. ?m|:))|\b(\d{1,2})(?:st|nd|rd|th)\b/.exec(text);
  const n = Number(day?.[1] ?? day?.[2]);
  if (n >= 1 && n <= 31) {
    const at = moment(zone, today.y, today.m, n);
    return { at: at < now - DAY ? moment(zone, today.y, today.m + 1, n) : at, exact: true };
  }
  return null;
}
