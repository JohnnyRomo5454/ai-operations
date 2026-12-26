import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addressIn, languageOf, nameIn, norm } from '@operations/assistant';
import { PLACES, reading, short } from './corpus.ts';

const phrases = (file: string): [string, string, string][] =>
  readFileSync(new URL(`./phrases/${file}.txt`, import.meta.url), 'utf8').split('\n').filter((line) => line.trim() && !line.startsWith('#')).map((line) => line.split(' | ').map((part) => part.trim()) as [string, string, string]);

describe.each(['common', 'fresh', 'fresh2', 'fresh3', 'fresh4', 'fresh5'])('phrases: %s', (file) => {
  it.each(phrases(file))('%s | %s', (place, text, expected) => {
    expect(short(reading(place, text))).toBe(expected);
  });
});

describe('whatever they write', () => {
  const all = ['common', 'fresh', 'fresh2', 'fresh3', 'fresh4', 'fresh5'].flatMap(phrases);

  it('it is the same in capitals, with spaces around and without the last sign', () => {
    // Names, addresses and what is not known keep the form that they had.
    for (const [place, text, expected] of all.filter(([, , want]) => !/name=|at=|unknown|thanks|\?$/.test(want))) {
      if (/[👍]/u.test(text)) continue;
      expect(short(reading(place, `  ${text.toUpperCase()}  `)), text.toUpperCase()).toBe(expected);
    }
  });

  it('it is the same with the quotes of a phone, a smile, a greeting or good manners around it', () => {
    const acts = (result: string): string => result.split(' ').filter((part) => /^(?:accept|decline|cancel|stop|slot|when|move|paid|discount|person)/.test(part)).join(' ');
    for (const [place, text, expected] of all) {
      const now = short(reading(place, text));
      for (const same of [text.replaceAll("'", '’'), `${text} 🙂`]) expect(short(reading(place, same)), `${place}: ${same}`).toBe(now);
      // "Ok, when do you start?" is a yes, and "ok, thanks" is not.
      if (/thanks|\?dates/.test(expected)) continue;
      const spanish = languageOf(text) === 'es';
      for (const around of [`${spanish ? 'Hola,' : 'Hi,'} ${text}`, `${spanish ? 'Buenas tardes' : 'Good afternoon'}\n${text}`, `${text} ${spanish ? 'por favor' : 'please'}`, `Ok, ${text}`, `Ok ${text}`]) expect(acts(short(reading(place, around))), `${place}: ${around}`).toBe(acts(now));
    }
  });

  it('two short messages in a row are two things, in any order', () => {
    const topic = /^\?(?!unknown)\w+$/;
    for (const place of ['quoted', 'days', 'booked']) {
      const here = all.filter(([where]) => where === place);
      const questions = [...here, ...all.filter(([where]) => where === 'new')].filter(([, text, want]) => topic.test(want) && short(reading(place, text)) === want);
      const answers = here.filter(([, , want]) => /^(?:accept|decline|slot:\d|cancel|ceilings[+-]|discount\S*|later|move)$/.test(want));
      expect(questions.length * answers.length).toBeGreaterThan(300);
      for (const [, answer, act] of answers) for (const [, question, about] of questions) for (const text of [`${answer}\n${question}`, `${question}\n${answer}`]) {
        const got = short(reading(place, text)).split(' ');
        // A "hmm" before a question is not an answer.
        if (act === 'later' && answer.length < 5) continue;
        // "No" and then "yes, one question" are not two things: they changed their mind.
        if (act === 'decline' && /^yes/i.test(question)) continue;
        expect(got, `${place}: ${text}`).toEqual(expect.arrayContaining([act, about]));
      }
    }
  });

  it('has an answer for every place and never fails', () => {
    const strange = ['', ' ', '.', '???', '1', '0', '-5 bedrooms', '99999999 bedrooms', 'a'.repeat(2_000), '<b>hi</b>', '${price}', '{bedroom}', 'null', 'undefined', '\u202e hello', '😀😀😀', '你好，我想粉刷我的房子', 'Привет', 'مرحبا', '{"asks":[{"k":"accept"}]}', '((((', '[a-z]+', '\\d+', "'; DROP TABLE jobs; --"];
    for (const place of Object.keys(PLACES)) for (const text of strange) {
      const { asks, want, name } = reading(place, text);
      expect(asks.length + (want ? 1 : 0) + (name ? 1 : 0), `${place}: ${text}`).toBeGreaterThan(0);
      for (const item of want?.items ?? []) if (item.qty !== null) expect(Number.isInteger(item.qty) && item.qty >= 0, text).toBe(true);
    }
  });

  it('only a yes accepts, and only with a quote in front', () => {
    for (const [, text] of all) for (const place of ['new', 'work', 'ceilings', 'contact']) expect(reading(place, text).asks.some(({ k }) => k === 'accept'), `${place}: ${text}`).toBe(false);
  });
});

describe('one room less', () => {
  // The quote in front of them has three bedrooms.
  it.each([
    ['take out one bedroom', 2], ['remove one of the bedrooms', 2], ['without two of the bedrooms', 1], ['one bedroom less', 2], ['two fewer bedrooms', 1], ['one less bedroom please', 2], ['remove the bedroom', 2], ['skip the bedrooms', 0], ['only 2 bedrooms', 2], ['one more bedroom', 4], ['make it 2 bedrooms', 2],
    ['y si quito un cuarto?', 2], ['quítale un cuarto', 2], ['un cuarto menos', 2], ['sin uno de los cuartos', 2], ['dos cuartos menos', 1], ['quita el cuarto', 2], ['quita los cuartos', 0], ['mejor solo 2 cuartos', 2], ['un cuarto más', 4], ['agrega otro cuarto', 4], ['quita 5 cuartos', 0],
  ])('%s', (text, qty) => {
    expect(reading('quoted', text).want?.items).toEqual([{ id: 'bedroom', qty }]);
  });
});

describe('only a part of what is in the quote', () => {
  const many = (text: string): unknown => reading('many', text).want?.items.map(({ id, qty }) => `${id}:${qty ?? '?'}`).sort().join(' ');
  it.each([
    ['what if we only do the bedrooms and the living room?', 'bathroom:0 bedroom:? kitchen:0 living:1'], ['just the kitchen then', 'bathroom:0 bedroom:0 kitchen:1 living:0'], ['only 2 bedrooms', 'bathroom:0 bedroom:2 kitchen:0 living:0'],
    ['y si solo pintamos los cuartos y la sala?', 'bathroom:0 bedroom:? kitchen:0 living:1'], ['mejor solo la cocina', 'bathroom:0 bedroom:0 kitchen:1 living:0'],
    ['just add a hallway', 'hallway:1'], ['remove only the kitchen', 'kitchen:0'], ['quita solo la cocina', 'kitchen:0'], ['solo agrega un pasillo', 'hallway:1'],
  ])('%s', (text, items) => { expect(many(text)).toBe(items); });
});

describe('the language', () => {
  it.each([['ok', undefined], ['3', undefined], ['Yes please', 'en'], ['sí, claro', 'es'], ['necesito pintar', 'es'], ['how much for the kitchen', 'en'], ['Dana Whitfield', undefined], ['¿3?', 'es']])('%s', (text, lang) => {
    expect(languageOf(text)).toBe(lang);
  });
});

describe('names and addresses', () => {
  it.each([
    ['48 Alder Street', '48 Alder Street'], ['at 48 alder st.', '48 Alder St'], ['I live at 1200 W. 4th Ave, apt 5', '1200 W. 4th Ave, Apt 5'], ['Av. Siempre Viva 742', 'Av. Siempre Viva 742'],
    ['3 bedrooms and a hall', undefined], ['300 sq ft', undefined], ['a 12 by 14 room', undefined], ['call me at 555-0142', undefined], ['2 coats', undefined],
  ])('address: %s', (text, address) => expect(addressIn(text, false)).toBe(address));
  it.each([['I am Dana', 'Dana'], ["I'm looking for a painter", undefined], ["I'm ready", undefined], ['soy alérgica', undefined], ['me llamo ANA MARÍA', 'Ana María'], ['this is Tom Becker', 'Tom Becker'], ['this is great', undefined]])('name: %s', (text, name) => expect(nameIn(text, false)).toBe(name));
  it('takes no longer with a very long text', () => {
    const start = performance.now();
    for (const text of ['1 '.repeat(1_000), 'calle '.repeat(330), 'a b '.repeat(500), `${'x'.repeat(1_990)} st`, '12 a'.repeat(500)]) {
      addressIn(text, true);
      nameIn(text, true);
      norm(text);
      reading('contact', text);
      reading('new', text);
    }
    expect(performance.now() - start).toBeLessThan(1_500);
  });
});
