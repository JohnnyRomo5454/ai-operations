import { expect, it } from 'vitest';
import { reading, short } from './corpus.ts';

/**
 * Orders written in every way that people use: with digits or words, commas or lines, in both languages. What is written by hand
 * in `phrases` finds what nobody thought of; this finds a room that is counted twice.
 */
const NAMES = {
  en: { bedroom: ['bedroom bedrooms', 'bed beds'], living: ['living room living rooms'], dining: ['dining room dining rooms'], kitchen: ['kitchen kitchens'], bathroom: ['bathroom bathrooms', 'bath baths'], hallway: ['hallway hallways', 'hall halls'], door: ['door doors'] },
  es: { bedroom: ['cuarto cuartos', 'habitación habitaciones', 'recámara recámaras', 'dormitorio dormitorios'], living: ['sala salas'], dining: ['comedor comedores'], kitchen: ['cocina cocinas'], bathroom: ['baño baños'], hallway: ['pasillo pasillos'], door: ['puerta puertas'] },
} as const;
const ORDER = ['bedroom', 'living', 'dining', 'kitchen', 'bathroom', 'hallway', 'door'] as const;
const NUMBERS = { en: ['one', 'two', 'three', 'four', 'five'], es: ['uno', 'dos', 'tres', 'cuatro', 'cinco'] };
const FEMALE = /^(?:habitación|recámara|sala|cocina|puerta)$/;

/** Always the same numbers, so a failure can be repeated. */
function dice(seed: number): <T>(list: readonly T[]) => T {
  let state = seed;
  return (list) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return list[((t ^ (t >>> 14)) >>> 0) % list.length] as (typeof list)[number];
  };
}

it('counts well the rooms of an order, however it is written', () => {
  const pick = dice(2027);
  const RUNS = Number(process.env['RUNS'] ?? 6_000);
  for (let run = 0; run < RUNS; run += 1) {
    const lang = pick(['en', 'es'] as const);
    const things = ORDER.filter(() => pick([true, false, false])).map((id) => ({ id, qty: pick([1, 1, 1, 2, 3, 4, 5]), at: pick([1, 2, 3, 4, 5, 6, 7, 8]) })).sort((a, b) => a.at - b.at);
    if (things.length === 0) continue;
    const parts = things.map(({ id, qty }) => {
      const words = pick(NAMES[lang][id]).split(' ');
      const half = words.length / 2;
      const [one, many] = [words.slice(0, half).join(' '), words.slice(half).join(' ')];
      if (qty > 1) return `${pick([String(qty), NUMBERS[lang][qty - 1] ?? ''])} ${many}`;
      return `${lang === 'en' ? pick(['', '1 ', 'one ', 'a ', 'the ', 'my ']) : pick(['', '1 ', FEMALE.test(one) ? 'una ' : 'un ', FEMALE.test(one) ? 'la ' : 'el ', 'mi '])}${one}`;
    });
    const and = lang === 'en' ? 'and' : 'y';
    const list = pick([parts.join(', '), parts.join(' + '), parts.join('\n'), parts.join(` ${and} `), parts.join(' '), parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${and} ${parts.at(-1)}` : (parts[0] ?? '')]);
    const [before, after] = lang === 'en'
      ? [pick(['', 'Hi, I need ', 'How much for ', 'I want to paint ', 'quote for ', 'we have ']), pick(['', '', ' please', '.', '?', '. Thanks!', ' with ceilings', ', no ceilings'])]
      : [pick(['', 'Hola, necesito pintar ', 'Cuánto cuesta ', 'quiero pintar ', 'cotización para ', 'son ']), pick(['', '', ' por favor', '.', '?', '. ¡Gracias!', ' con techos', ', sin techos'])];
    const want = [...ORDER.flatMap((id) => things.filter((thing) => thing.id === id).map(({ qty }) => `${id}:${qty}`)), ...(/with|con/.test(after) ? ['ceilings+'] : /no |sin/.test(after) ? ['ceilings-'] : [])];
    const text = `${before}${list}${after}`;
    expect(short(reading('new', text)), text).toBe(want.join(' '));
  }
});
