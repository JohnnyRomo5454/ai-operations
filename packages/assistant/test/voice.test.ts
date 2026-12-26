import { describe, expect, it } from 'vitest';
import { describe as describeWork, Engine, moment, money, nothing, readMoney, type Lang, type Line, type Ms, type Settlement } from '@operations/engine';
import { MemoryStore, Sandbox } from '@operations/sandbox';
import { clock, dateIn, longDate, makeReader, norm, shortDate, topicText, voice } from '@operations/assistant';
import { larkmere } from '../../../companies/larkmere.ts';
import { larkmereWords } from '../../../companies/larkmere.words.ts';
import { NOW } from './corpus.ts';

const ZONE = larkmere.timeZone;

/** A customer that writes, an owner that decides, and the words that each one reads. */
async function talk(lang: Lang, script: (string | Settlement | { days: number })[]): Promise<{ said: string[]; lines: Line[][]; engine: Engine }> {
  let now: Ms = NOW;
  let n = 0;
  const box = new Sandbox({ company: larkmere, now: () => now, read: makeReader(larkmereWords) });
  const engine = await Engine.open({ company: larkmere, store: new MemoryStore(), services: box.services, voice, now: () => now, id: () => `i${++n}`, report: (problem) => { throw problem; } });
  for (const step of script) {
    const job = [...engine.state.jobs.values()][0];
    if (typeof step === 'string') {
      await engine.receive({ from: '555-0142', text: step, external: `e${++n}`, lang });
      now += 1_600;
    } else if ('days' in step) now += step.days * 86_400_000;
    else if (job?.open[0]) await engine.settle(job.open[0].id, step);
    await engine.run();
  }
  const log = [...engine.state.jobs.values()].flatMap((job) => job.log.flatMap((event) => (event.type === 'said' ? [event] : [])));
  return { said: log.map(({ text }) => text), lines: log.map(({ lines }) => lines), engine };
}

const whole = {
  en: ['Hi! I need three bedrooms painted.', 'Yes, ceilings too', 'Dana Whitfield, 48 Alder Street', { how: 'approve' }, 'can I get a discount?', { how: 'refuse' }, 'ok, let’s do it', 'monday', 'the first one', 'can we change the day?', 'friday', 'the second one', 'do I have to be home?'],
  es: ['Hola, necesito pintar tres cuartos', 'sí, con techos', 'Marta Ruiz, calle Los Pinos 482', { how: 'approve' }, 'me haces un descuento?', { how: 'refuse' }, 'está bien, sigamos', 'el lunes', 'el primero', 'podemos cambiar el día?', 'el viernes', 'el segundo', 'tengo que estar en casa?'],
} satisfies Record<Lang, (string | Settlement)[]>;

describe('a whole conversation', () => {
  it('in English', async () => {
    const { said } = await talk('en', whole.en as (string | Settlement)[]);
    expect(said).toMatchInlineSnapshot(`
      [
        "Hi! I’m the AI assistant at Larkmere Painting. I can write you a quote for 3 bedrooms. Should we paint the ceilings too?",
        "Got it: 3 bedrooms, with ceilings. What’s your name, and the address of the job?",
        "Thanks, Dana. Your quote is ready. Someone here checks it before it goes out, and you’ll get it in this chat.",
        "Here is your quote, Dana: 3 bedrooms, with ceilings, $1,680.00 before tax. It’s good until February 4. Shall we go ahead?",
        "I can’t change a price by myself. I’m asking the person in charge, and I’ll write to you here.",
        "I asked, and this time we can’t lower the price. Your quote stays as it is, and it’s good until February 4.",
        "Great, Dana! It takes 2 days of work. The crew can start on Wednesday January 6, Thursday January 7 or Friday January 8, at 8:00 AM. Which day works for you?",
        "The crew can also start on Monday January 11, Monday January 18 or Monday January 25, at 8:00 AM. Which day works for you?",
        "You’re booked, Dana: Monday, January 11, at 8:00 AM, at 48 Alder Street. I’ll write to you the day before.",
        "Of course, let’s find another day.",
        "The crew can also start on Wednesday January 6, Thursday January 7 or Friday January 8, at 8:00 AM. Which day works for you?",
        "You’re booked, Dana: Friday, January 8, at 8:00 AM, at 48 Alder Street. I’ll write to you the day before.",
        "Sorry, I didn’t understand that. The crew comes on Friday, January 8, at 8:00 AM, to 48 Alder Street.",
        "You don’t have to be home. You can leave us a key or a door code.",
      ]
    `);
  });
  it('in Spanish', async () => {
    const { said } = await talk('es', whole.es as (string | Settlement)[]);
    expect(said).toMatchInlineSnapshot(`
      [
        "¡Hola! Soy el asistente de IA de Larkmere Painting. Te hago la cotización de 3 cuartos. ¿Pintamos también los techos?",
        "Anotado: 3 cuartos, con techos. ¿Cuál es tu nombre y la dirección del trabajo?",
        "Gracias, Marta. Tu cotización ya está lista. Una persona la revisa antes de enviarla, y te llega por este chat.",
        "Aquí está tu cotización, Marta: 3 cuartos, con techos, $1,680.00 antes de impuestos. Vale hasta el 4 de febrero. ¿Seguimos?",
        "Yo no puedo cambiar un precio. Le pregunto a la persona encargada y te escribo por aquí.",
        "Pregunté, y esta vez no podemos bajar el precio. Tu cotización sigue igual y vale hasta el 4 de febrero.",
        "¡Perfecto, Marta! Son 2 días de trabajo. El equipo puede empezar el miércoles 6 de enero, el jueves 7 de enero o el viernes 8 de enero, a las 8:00 a. m. ¿Qué día te queda bien?",
        "El equipo también puede empezar el lunes 11 de enero, el lunes 18 de enero o el lunes 25 de enero, a las 8:00 a. m. ¿Qué día te queda bien?",
        "Quedó agendado, Marta: lunes 11 de enero a las 8:00 a. m., en Calle Los Pinos 482. Te escribo el día antes.",
        "Claro, busquemos otro día.",
        "El equipo también puede empezar el miércoles 6 de enero, el jueves 7 de enero o el viernes 8 de enero, a las 8:00 a. m. ¿Qué día te queda bien?",
        "Quedó agendado, Marta: viernes 8 de enero a las 8:00 a. m., en Calle Los Pinos 482. Te escribo el día antes.",
        "Disculpa, no te entendí. El equipo va el viernes 8 de enero a las 8:00 a. m., a Calle Los Pinos 482.",
        "No tienes que quedarte en casa. Puedes dejarnos una llave o el código de la puerta.",
      ]
    `);
  });
  it('changes to the language of the customer', async () => {
    const { said } = await talk('en', ['Hola, quiero pintar la cocina', 'no', 'thanks, the name is Dana and I live at 48 Alder Street']);
    expect(said[0]).toContain('asistente de IA');
    expect(said[1]).toContain('dirección');
    expect(said[2]).toContain('Here is your quote');
  });
});

describe('the words', () => {
  const slots = [6, 7, 8].map((d) => ({ start: moment(ZONE, 2027, 1, d, 8), end: moment(ZONE, 2027, 1, d, 17) }));
  const want = { ...nothing(), items: [{ id: 'bedroom', qty: 3 }], flags: { ceilings: true } };
  const until = moment(ZONE, 2027, 2, 4);
  const every: Line[] = [
    { say: 'hello' }, ...['ceilings', 'contact', 'name', 'address', 'work', 'rooms', 'many:cabinet', 'many:deck', 'many:bedroom'].flatMap((what): Line[] => [{ say: 'ask', what, want }, { say: 'ask', what, want, again: true }]),
    ...larkmere.topics.map(({ id }): Line => ({ say: 'topic', id })), { say: 'checking' }, { say: 'still_checking' }, { say: 'quote', version: 1, total: 168_000, want, until }, { say: 'quote', version: 2, total: 168_000, want, until, changed: true },
    { say: 'quote_again', version: 2 }, { say: 'expired' }, { say: 'times', days: 1, slots, first: true }, { say: 'times', days: 2, slots }, { say: 'times', days: 2, slots: slots.slice(0, 1), full: true }, { say: 'taken', slots }, { say: 'booked', slot: slots[2] ?? { start: 0, end: 0 } },
    { say: 'visit', slot: slots[2] ?? { start: 0, end: 0 } }, { say: 'moving' }, { say: 'which_day' }, { say: 'pay', number: 2001, total: 168_000 }, { say: 'go_ahead' }, { say: 'noted' }, { say: 'later', pay: true }, { say: 'visit_soon', slot: slots[0] ?? { start: 0, end: 0 } }, { say: 'invoice', number: 2001, total: 168_000 }, { say: 'paid', total: 168_000 },
    ...(['question', 'quote', 'times', 'invoice'] as const).flatMap((about): Line[] => [{ say: 'nudge', about, n: 1, last: false, number: 2001 }, { say: 'nudge', about, n: 2, last: true, number: 2001 }]),
    ...(['asked', 'complaint', 'damage', 'refund', 'legal', 'unclear', 'says_paid', 'late_change', 'more_work', 'new_address', 'no_times'] as const).map((why): Line => ({ say: 'person', why })),
    { say: 'finding_out' }, { say: 'passing_on' }, { say: 'still_asking' }, { say: 'lines' }, { say: 'fine' }, { say: 'asking_discount' }, { say: 'no_discount' }, { say: 'discount_later' }, { say: 'robot' }, { say: 'trick' }, { say: 'not_ours' }, { say: 'welcome' }, { say: 'how_can_i_help' },
    { say: 'later' }, { say: 'later', until }, { say: 'declined' }, { say: 'cancelled' }, { say: 'stopped' }, { say: 'unclear' }, { say: 'service_down', service: 'ai' }, { say: 'service_down', service: 'calendar' },
  ];
  const job = { id: 'J', n: 1, at: NOW, changed: NOW, phone: '555-0142', want, messages: [], unread: [], heard: NOW, met: true, asks: [], asked: 'ceilings', misses: 0, open: [], settled: [], slots: [], hold: false, nudges: 0, log: [], address: '48 Alder Street', invoice: { number: 2001, total: 168_000, at: NOW }, quote: { version: 1, at: NOW, lines: [], off: 0, total: 168_000, approved: true, until } };

  it.each(['en', 'es'] as const)('everything has its sentence in %s, well written', (lang) => {
    for (const name of [undefined, 'Dana Whitfield']) for (const line of every) {
      const text = voice([line], { job: { ...job, lang, name }, company: larkmere, topics: larkmere.topics, now: NOW });
      expect(text, JSON.stringify(line)).toMatch(/^[A-ZÁÉÍÓÚ¿¡]/);
      expect(text, JSON.stringify(line)).toMatch(/[.?!]$/);
      expect(text, text).not.toMatch(/undefined|null|NaN|\{|\}| {2}|\.\.|,,| ,| \.|\bcuadrilla/);
      if (lang === 'es') expect((text.match(/¿/g) ?? []).length, text).toBe((text.match(/\?/g) ?? []).length);
      // Every amount that a customer reads is in what the code decided to say, or in the price list.
      const known = [168_000, ...larkmere.items.map(({ cents }) => cents)].map(money);
      for (const amount of text.match(/\$[\d,]+\.\d\d/g) ?? []) expect(known).toContain(amount);
    }
  });

  it('never says in one language what only exists in the other', () => {
    for (const topic of larkmere.topics) for (const lang of ['en', 'es'] as const) expect(topicText(topic, larkmere, lang).length).toBeGreaterThan(10);
    expect(new Set(larkmere.topics.map(({ id }) => id)).size).toBe(larkmere.topics.length);
    // Everything that the reader can recognise has an answer written by the company.
    for (const [id] of larkmereWords.topics) expect(larkmere.topics.some((topic) => topic.id === id), id).toBe(true);
    for (const id of Object.keys(larkmereWords.items)) expect(larkmere.items.some((item) => item.id === id), id).toBe(true);
  });

  it('counts well', () => {
    const say = (items: Record<string, number>, flags = {}, other: { en: string; es: string }[] = []): string[] => (['en', 'es'] as const).map((lang) => describeWork({ ...nothing(), items: Object.entries(items).map(([id, qty]) => ({ id, qty })), flags, other }, larkmere, lang));
    expect(say({ bedroom: 1 })).toEqual(['1 bedroom', '1 cuarto']);
    expect(say({ bedroom: 3, kitchen: 1 }, { ceilings: true })).toEqual(['3 bedrooms and 1 kitchen, with ceilings', '3 cuartos y 1 cocina, con techos']);
    expect(say({ deck: 240 })).toEqual(['240 sq ft of deck', '240 pies² de terraza de madera']);
    expect(say({ door: 2 }, { ceilings: true })).toEqual(['2 doors', '2 puertas']);
    expect(say({ bedroom: 1 }, {}, [{ en: 'Garage', es: 'Garaje' }])).toEqual(['1 bedroom and garage', '1 cuarto y garaje']);
    expect(say({}, {}, [{ en: 'Garage', es: 'Garaje' }])).toEqual(['Garage', 'Garaje']);
  });
});

describe('dates and money', () => {
  it('writes them in each language', () => {
    const at = moment(ZONE, 2027, 1, 5, 14, 5);
    expect([longDate(at, ZONE, 'en'), longDate(at, ZONE, 'es'), shortDate(at, ZONE, 'en'), shortDate(at, ZONE, 'es')]).toEqual(['Tuesday, January 5', 'martes 5 de enero', 'Tue, Jan 5', 'mar 5 ene']);
    expect([clock(at, ZONE, 'en'), clock(at, ZONE, 'es'), clock(moment(ZONE, 2027, 1, 5, 0, 0), ZONE, 'en'), clock(moment(ZONE, 2027, 1, 5, 12, 0), ZONE, 'en')].map((text) => text.replaceAll('\u00a0', ' '))).toEqual(['2:05 PM', '2:05 p. m.', '12:00 AM', '12:00 PM']);
  });

  it('understands a day', () => {
    const day = (text: string): string | number | undefined => { const found = dateIn(norm(text), NOW, ZONE); return found ? (found.at === undefined ? found.weekday : new Date(found.at).toISOString().slice(0, 10)) : undefined; };
    expect(['tomorrow', 'pasado mañana', 'January 15', '3 de febrero', 'dec 24', 'the 20th', 'next week', 'el viernes', 'weekend', 'nothing here', 'in the morning', 'por la mañana', 'may I ask something', '32 de enero'].map(day)).toEqual(['2027-01-06', '2027-01-07', '2027-01-15', '2027-02-03', '2027-12-24', '2027-01-20', '2027-01-11', 5, 6, undefined, undefined, undefined, undefined, undefined]);
  });

  it('reads and writes money without losing a cent', () => {
    expect([0, 5, 99, 100, 168_000, 123_456_789, -950].map(money)).toEqual(['$0.00', '$0.05', '$0.99', '$1.00', '$1,680.00', '$1,234,567.89', '-$9.50']);
    expect(['1,680', '$ 1680.50', '0.5', '12,34', '1.234,5', '', 'abc', '-5', '1e5', '99999999'].map(readMoney)).toEqual([168_000, 168_050, 50, null, null, null, null, null, null, null]);
  });
});
