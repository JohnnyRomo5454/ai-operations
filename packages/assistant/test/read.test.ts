import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addressIn, languageOf, nameIn, norm } from '@operations/assistant';
import { PLACES, reading, short } from './corpus.ts';

const phrases = (file: string): [string, string, string][] =>
  readFileSync(new URL(`./phrases/${file}.txt`, import.meta.url), 'utf8').split('\n').filter((line) => line.trim() && !line.startsWith('#')).map((line) => line.split(' | ').map((part) => part.trim()) as [string, string, string]);

describe.each(['common', 'fresh', 'fresh2', 'fresh3'])('phrases: %s', (file) => {
  it.each(phrases(file))('%s | %s', (place, text, expected) => {
    expect(short(reading(place, text))).toBe(expected);
  });
});

describe('whatever they write', () => {
  const all = ['common', 'fresh', 'fresh2', 'fresh3'].flatMap(phrases);

  it('it is the same in capitals, with spaces around and without the last sign', () => {
    // Names, addresses and what is not known keep the form that they had.
    for (const [place, text, expected] of all.filter(([, , want]) => !/name=|at=|unknown|thanks|\?$/.test(want))) {
      if (/[👍]/u.test(text)) continue;
      expect(short(reading(place, `  ${text.toUpperCase()}  `)), text.toUpperCase()).toBe(expected);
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
