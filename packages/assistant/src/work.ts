import { itemOf, type Both, type Job, type Lang, type ReadInput, type Want } from '@operations/engine';
import { ASKING, core, type Part } from './sayings.ts';
import { number } from './text.ts';

/* What they want to paint and how many, out of what they write. */

/** How people name the things of a trade. Each company of the demo has its own. */
export type Words = {
  spelling: readonly string[];
  before: readonly (readonly [RegExp, string])[];
  items: Record<string, RegExp>;
  flags: Record<string, RegExp>;
  only: RegExp;
  whole: RegExp;
  home: RegExp;
  other: readonly (readonly [RegExp, Both])[];
  notOurs: RegExp;
  topics: readonly (readonly [string, RegExp])[];
};

export const mentions = (line: string, words: Words): boolean =>
  [...Object.values(words.items), ...Object.values(words.flags), ...words.other.map(([rule]) => rule), words.whole].some((rule) => rule.test(line));

const NOT = /\b(?:no|not|leave|leaving|keep|dejen|deja|dejar|dejemos|take out|taking out|leaving out|remove|drop|without|skip|except(?: for)?|but not|leave out|minus|don't (?:paint|need|want|do)|sin|menos|excepto|salvo|quit\w+|sac\w+|elimin\w+|no (?:pinten|incluyas?|quiero))(?: (?:the|my|any|el|la|los|las|mi|mis|incluir|include|do|paint|pintar|only|just|solo|solamente))*$/;

/** Where "remove" is the work and not a no: "remove the wallpaper". */
const NOT_THAT = /\b(?:no|not|without|except(?: for)?|but not|sin|menos|excepto|salvo)(?: (?:the|my|any|el|la|los|las|mi|mis))*$/;
const SKIP = new Set('the my our your of big small large little other old new nice main upstairs downstairs interior inside regular standard normal extra spare guest master kids all these those el la los las mi mis nuestro nuestra de grandes grande pequenos pequenas pequeno pequena otros otras chicos chico amplios interiores viejos nuevos total full empty vacios vacias double single'.split(' '));
const MORE = /\b(?:another|(?:one|two|three|1|2|3) (?:more|extra|additional)|an? (?:extra|additional)|otr[oa]s?|(?:un|una|dos|tres|1|2|3) (?:mas|extra|adicional(?:es)?))(?: \w+)?$/;

/** "Take out one bedroom", "one bathroom less": how many fewer, and not how many. */
const FEWER = /\b(?:remove|take out|take off|drop|skip|without|minus|cut|quit\w+|sac\w+|elimin\w+|rest\w+|menos|sin)(?: (?:out|only|just|solo))? (one|two|three|\d|una?|uno|dos|tres)(?: (?:of|de) (?:the|my|those|los|las|mis|esos|esas))?$|\b(one|two|three|\d) (?:less|fewer)$/;
const ONLY = /\b(?:only|just|solo|solamente|nada mas|unicamente)\b/;
const ADDS_OR_TAKES = /\b(?:add|another|more|extra|also|too|plus|remove|skip|without|take out|drop|agreg\w*|anad\w*|otr[oa]s?|mas|tambien|sin|quit\w*|sac\w*|elimin\w*)\b/;

/** A question about an extra, that does not ask for it: "what color would the ceilings be?". */
const ABOUT_IT = /^(?:what|which|how(?! much)|why|are|is(?! it possible| there a way)|does|do (?:the|they)|que|cual(?:es)?|como|de que|estan?|son|incluyen?|por que)\b/;

/** "The trim is new, so leave it": the no comes after. */
const LEFT_ALONE = /^ (?:is|are|look|looks|esta|estan|son|es) (?:already |still |ya |muy )?(?:new|fine|ok|okay|good|done|great|perfect|nuev[oa]s?|bien|perfect[oa]s?)\b|\b(?:leave|skip|drop) (?:it|them|that)\b|\bdej(?:a|e|en)l[oa]s?\b|\bno l[oa]s? (?:pint|toqu)\w+/;

/** How many, from what is written right before or right after a room. Null when they say a plural and no number. */
function count(before: string, thing: string, after: string): { qty: number | null; more: boolean } {
  const more = MORE.test(before) || /^ (?:mas|more|extra|adicional)\b/.test(after);
  const next = /^\s?(?:[:=]|x|\()\s?(\d{1,2})\b(?!\s?(?:x|by|por|ft|'|feet))/.exec(after);
  if (next) return { qty: Number(next[1]), more };
  for (const word of before.split(/[^a-z0-9.']+/).filter(Boolean).reverse().slice(0, 4)) {
    const n = number(word);
    if (n !== null) return { qty: n, more };
    if (!SKIP.has(word) && word !== 'another' && word !== 'more' && word !== 'otro' && word !== 'otra') break;
  }
  return { qty: /s$/.test(thing) && !/^(?:living|dining|pass)/.test(thing) ? null : 1, more };
}

type Sizes = { area?: number; length?: number; sides?: [number, number]; rest: string };
const FEET = 3.281;

/** Measures leave the text before counting: in "a 12 by 14 bedroom" nobody has twelve bedrooms. */
function sizes(plain: string): Sizes {
  const found: Sizes = { rest: plain };
  const metric = (unit: string | undefined): boolean => /^m/.test(unit ?? '');
  found.rest = found.rest.replace(/\b(\d+(?:[.,]\d+)?) ?(ft|feet|foot|'|pies?|mts?|metros?|m)? ?(?:x|by|por|×|\*) ?(\d+(?:[.,]\d+)?) ?(ft|feet|foot|'|pies?|mts?|metros?|m)?\b/g, (_all, a: string, ua: string | undefined, b: string, ub: string | undefined) => {
    const scale = metric(ub ?? ua) ? FEET : 1;
    const x = Number(a.replace(',', '.')) * scale;
    const y = Number(b.replace(',', '.')) * scale;
    found.area = Math.ceil(x * y);
    found.sides = [Math.round(x), Math.round(y)];
    return ' ';
  });
  found.rest = found.rest.replace(/\b(\d[\d,.]*) ?(sq\.? ?(?:ft|feet|foot)\.?|square (?:feet|foot|meters?)|sqft|sf|pies cuadrados|pies2|ft2|m2|metros cuadrados|mts2)(?!\w)/g, (_all, n: string, unit: string) => {
    found.area = Math.ceil(Number(n.replace(/,/g, '')) * (/^m|meter/.test(unit) ? FEET * FEET : 1));
    return ' ';
  });
  found.rest = found.rest.replace(/\b(\d+(?:\.\d+)?)[ -]?(ft|feet|foot|pies?|metros?|mts?|m)\b/g, (_all, n: string, unit: string) => {
    found.length = Math.ceil(Number(n) * (metric(unit) ? FEET : 1));
    return ' ';
  });
  return found;
}

export function readWork(text: string, parts: readonly Part[], want: Want, job: Job, words: Words, company: ReadInput['company']): void {
  const size = sizes(text.replace(/\$ ?\d[\d,.]*/g, ' ').replace(/\b\d{1,2} ?(?:%|percent|por ?ciento)/g, ' '));
  let rest = size.rest;
  // What is already counted stays as a word that means nothing: in "2 bedrooms, kitchen", the 2 is not of the kitchen.
  const blank = (rule: RegExp): boolean => {
    const before = rest;
    rest = rest.replace(new RegExp(rule.source, 'g'), (all) => 'x'.repeat(all.length));
    return rest !== before;
  };
  // "The house has 4 bedrooms but I only need the kitchen": the first part is not an order.
  rest = rest.replace(/\b(?:has|have|there are|tiene|hay)\b[^.;!?]*?\b(?:but|pero)\b/g, ' ');
  const asked = job.quote ? null : job.asked;
  const cabinets = words.items['cabinet']?.test(rest) || asked === 'many:cabinet';

  // Extras: with them, without them, or a question about what they cost.
  for (const [flag, rule] of Object.entries(words.flags)) {
    const found = rule.exec(rest);
    if (!found) continue;
    const before = rest.slice(0, found.index).replace(/ +$/, '');
    const after = rest.slice(found.index + found[0].length);
    const line = rest.slice(rest.lastIndexOf('\n', found.index) + 1).split('\n')[0] ?? '';
    // "Ceilings too, how much is that?" is a yes and a question.
    const piece = line.split(/[,;]/).find((part) => rule.test(part)) ?? line;
    const chosen = /\b(?:too|also|as well|please|add|yes|yeah|tambien|agreg\w*|inclu(?:ye|yan|yel\w+|ir)|porfa\w*|por favor)\b/.test(piece) && !/\b(?:how much|cuanto|price|precio|cost)\b/.test(piece);
    if (!chosen && job.want.items.length > 0 && ASKING.test(line) && (/\b(?:how much|cuanto|cost|price|precio|extra)\b/.test(line) || ABOUT_IT.test(core(line)))) {
      // "And without the ceilings, how much is it?" is another quote. Before the first one, it is only a question.
      if (job.quote && !ABOUT_IT.test(core(line))) want.flags[flag] = !NOT.test(before);
      blank(rule);
      continue;
    }
    const fresh = job.want.items.length === 0;
    const some = Object.values(words.items).some((item) => item.test(before));
    // "Only the ceilings", "4 ceilings", "the ceilings of two rooms": the walls are not in the order.
    const alone = fresh && (/\b(?:just|only|solo|solamente|nada mas)(?: the| los| las| my| mis)?$/.test(before) || (/^ (?:only|solamente|nada mas|unicamente)\b/.test(after) && !/\b(?:walls?|paredes?) (?:and|y|&|\+)$/.test(before)) || (!some && (/\b(?:\d+|one|two|three|four|five|dos|tres|cuatro|cinco)$/.test(before) || /^ (?:in|of|for|de|en|del)\b/.test(after))));
    const text = { ceilings: { en: 'Ceilings only', es: 'Solo los techos' }, trim: { en: 'Baseboards and trim only', es: 'Solo zócalos y molduras' } }[flag];
    blank(rule);
    if (alone && text) {
      want.other.push(text);
      for (const item of Object.values(words.items)) blank(item);
    }
    else want.flags[flag] = !(NOT.test(before) || LEFT_ALONE.test(after.split('\n')[0] ?? '') || /^ (?:no|not|aren't|are fine|stay|are ok|as (?:is|they)|alone|estan bien|se quedan|como estan|asi)\b/.test(after));
  }
  if (words.only.test(text)) want.flags['ceilings'] = false;

  if (words.home.test(rest)) {
    blank(words.home);
    want.vague = true;
  }
  for (const [rule, name] of words.other) if (rule.test(rest) && !NOT_THAT.test(rest.slice(0, rule.exec(rest)?.index ?? 0).replace(/ +$/, ''))) {
    // "A mural for my daughter's room": the room is where it goes, and not another order.
    const found = rule.exec(rest);
    const where = found && /^ (?:for|in|on|of|at|para|en|de|del)\b[^,.;]*?(?= (?:and|y|plus|also)\b|[,.;]|$)/.exec(rest.slice(found.index + found[0].length));
    if (found && where) rest = rest.slice(0, found.index + found[0].length) + ' '.repeat(where[0].length) + rest.slice(found.index + found[0].length + where[0].length);
    blank(rule);
    want.other.push(name);
  }

  for (const [id, rule] of Object.entries(words.items)) {
    // With cabinets in the sentence, the doors are the doors of the cabinets.
    if (id === 'door' && cabinets) continue;
    let total: number | null = 0;
    let any = false;
    let more = false;
    for (const found of rest.matchAll(new RegExp(rule.source, 'g'))) {
      const before = rest.slice(0, found.index).replace(/ +$/, '');
      const said = count(before, found[0], rest.slice(found.index + found[0].length));
      const now = job.want.items.find((item) => item.id === id)?.qty ?? 0;
      any = true;
      more ||= said.more;
      const fewer = FEWER.exec(before);
      if (fewer || /^ (?:less|fewer|menos)\b/.test(rest.slice(found.index + found[0].length))) {
        total = Math.max(0, now - (number(fewer?.[1] ?? fewer?.[2] ?? '') ?? said.qty ?? 1));
        more = false;
        break;
      }
      // "Take out the bedroom", with three of them, is one of the three.
      if (NOT.test(before)) { total = /s$/.test(found[0]) ? 0 : Math.max(0, now - 1); more = false; break; }
      total = said.qty === null || total === null ? null : total + said.qty;
    }
    if (!any) continue;
    blank(rule);
    const unit = itemOf(company, id)?.unit;
    if (unit === 'sqft') total = size.area ?? null;
    if (unit === 'ft') total = size.length ?? null;
    if (id === 'cabinet') total = doors(text);
    // With the work done, "another bedroom" is one, and not one more than the ones that are painted.
    if (more && total !== null && unit === 'each' && job.done === undefined) total += job.want.items.find((item) => item.id === id)?.qty ?? 0;
    want.items.push({ id, qty: total });
  }
  // "3 rooms: the kitchen, the living room and a bathroom" are three, and not six.
  if (want.items.some(({ id }) => id !== 'room' && id !== 'office' && itemOf(company, id)?.asks) && !/\b(?:\d+|two|three|four|five|six|dos|tres|cuatro|cinco|seis) (?:rooms|espacios|ambientes) (?:and|y|plus|\+) /.test(text) && !/\b(?:more|other|mas|otr[oa]s)\b/.test(text)) {
    const side = text.match(/\bsiderooms?\b/g)?.length ?? 0;
    want.items = want.items.flatMap((item) => (item.id !== 'room' ? [item] : side > 0 ? [{ id: 'room', qty: side }] : []));
  }

  // "What if we only do the bedrooms?", with a quote in front, takes out all the rest.
  if (job.quote && want.items.length > 0) for (const { text: part } of parts) {
    const only = ONLY.exec(part);
    const firstOf = (id: string): number => words.items[id]?.exec(part)?.index ?? -1;
    if (!only || ADDS_OR_TAKES.test(part) || !want.items.some(({ id }) => firstOf(id) > only.index)) continue;
    for (const { id } of job.want.items) if (!want.items.some((item) => item.id === id)) want.items.push({ id, qty: 0 });
  }

  // "A dental office with 3 rooms": the office is the place.
  const rooms = want.items.find(({ id }) => id === 'room');
  if (rooms?.qty && rooms.qty > 1) want.items = want.items.filter(({ id, qty }) => id !== 'office' || qty !== 1);

  // They were asked how many, and they answer only that.
  if (asked?.startsWith('many:') && want.items.length === 0) {
    const id = asked.slice(5);
    const unit = itemOf(company, id)?.unit;
    const only = parts.map(({ says }) => alone(says)).find((n) => n !== null) ?? null;
    const n = unit === 'sqft' ? (size.area ?? only) : unit === 'ft' ? (size.length ?? only) : (doors(text) ?? only);
    if (n !== null) want.items.push({ id, qty: n });
  }

  // A very big room does not have the price of a room.
  const only = want.items.length === 1 ? want.items[0] : undefined;
  if (size.area !== undefined && size.area > 400 && only && itemOf(company, only.id)?.asks) {
    const [x, y] = size.sides ?? [];
    const item = itemOf(company, only.id);
    const name = (lang: Lang, unit: string): string => {
      const one = item?.name[lang][0] ?? only.id;
      return `${one.charAt(0).toUpperCase()}${one.slice(1)}, ${x && y ? `${x} × ${y} ${unit}` : `${size.area} ${unit}²`}`;
    };
    want.items = [];
    want.other.push({ en: name('en', 'ft'), es: name('es', 'pies') });
  }
  // When the work is done, "the house" is only another job if they want a price or paint for it.
  const another = job.done !== undefined && /\b(?:quote|estimate|price|paint|cotiz\w+|presupuesto|precio|pintar|pinten)\b/.test(text);
  if (want.items.length === 0 && want.other.length === 0 && (job.want.items.length === 0 || another) && words.whole.test(text)) want.vague = true;
  // "All the bedrooms, there are 4": the number comes after.
  const later = /\b(?:there (?:are|r)|son|hay|total of) (\d{1,2}|[a-z]+)\b/.exec(text)?.[1];
  const unknown = want.items.filter(({ qty }) => qty === null);
  if (later && unknown.length === 1 && unknown[0] && number(later) !== null) unknown[0].qty = number(later);
  if (want.items.length > 0) want.vague = false;
}

const doors = (text: string): number | null => {
  for (const [, word = ''] of text.matchAll(/\b(\d{1,3}|[a-z]+)(?: (?:cabinet|kitchen|small|big|upper|lower))* (?:doors?|puertas?|cabinets?|gabinetes?|units?|pieces?|piezas?)\b/g)) {
    const n = number(word);
    if (n !== null && !/^(?:a|an|un|una)$/.test(word)) return n;
  }
  return null;
};

/** An answer that is only a number: "14", "about 200", "como unas veinte". */
const alone = (text: string): number | null => {
  const found = /^(?:about|around|like|maybe|i think|just|it's|its|there are|they are|approximately|roughly|more or less|como|unas?|unos|aproximadamente|mas o menos|son|creo que|solo|hay|tiene)?(?: (?:unas?|unos|about|around))? ?(\d[\d,]*|[a-z]+)(?: (?:more or less|or so|mas o menos|aproximadamente|in total|en total))?[.! ]*$/.exec(text.trim());
  return found?.[1] ? number(found[1].replace(',', '')) : null;
};
