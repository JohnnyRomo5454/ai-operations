import { dayAt, HOUR, MINUTE, type Both, type Job, type Ms, type Settlement } from '@operations/engine';
import type { Act, Script } from '@operations/sandbox';

/** The customers that are already there when somebody opens the demo. All of them are invented. */

const YES: Both = { en: 'Yes, go ahead', es: 'Sí, sigamos' };
const both = (en: string, es: string): Both => ({ en, es });
const say = (at: Ms, en: string, es: string): Act => ({ at, do: 'write', text: both(en, es) });
const settle = (at: Ms, how: Settlement): Act => ({ at, do: 'settle', how });

/** Accepts the quote and takes the first day that is good. */
function* books(job: () => Job, at: Ms, good: (start: Ms) => boolean = () => true): Generator<Act> {
  yield { at, do: 'tap', tap: { k: 'accept', version: job().quote?.version ?? 1 }, text: YES };
  yield* chooses(job, at, good);
}
function* chooses(job: () => Job, at: Ms, good: (start: Ms) => boolean = () => true): Generator<Act> {
  const starts = job().slots.map(({ start }) => start);
  const start = starts.find(good) ?? starts[0];
  if (start !== undefined) yield { at: at + 9 * MINUTE, do: 'tap', tap: { k: 'slot', start }, text: both('That day is perfect', 'Ese día me queda perfecto') };
}

export function larkmereSample(now: Ms, zone: string): Script[] {
  /** Some days ago, at an hour. */
  const day = (days: number, h: number, mi: number): Ms => dayAt(now, zone, -days, h, mi);
  const ago = (minutes: number): Ms => now - minutes * MINUTE;
  const later = (start: Ms): boolean => start > now + HOUR;
  const done = (job: () => Job): Act => settle((job().visit?.slot.end ?? now) + 22 * MINUTE, { how: 'done' });

  return [
    { phone: '555-0121', *play(job) {
      yield say(day(15, 9, 14), 'Hello, I need the living room and the hallway painted', 'Hola, necesito pintar la sala y el pasillo');
      yield say(day(15, 9, 20), 'Just the walls', 'Solo las paredes');
      yield say(day(15, 9, 26), 'Victor Lang, 310 Harbor Road', 'Victor Lang, 310 Harbor Road');
      yield* books(job, day(15, 11, 5));
      yield done(job);
      yield { at: (job().done ?? now) + 16 * HOUR, do: 'pay' };
    } },
    { phone: '555-0122', *play(job) {
      yield say(day(12, 13, 40), 'Hi, how much is it to paint one bedroom?', 'Hola, ¿cuánto cuesta pintar un cuarto?');
      yield say(day(12, 13, 52), 'No ceiling. Ben Walsh, 77 Mill Street', 'Sin techo. Ben Walsh, 77 Mill Street');
      void job;
    } },
    { phone: '555-0123', *play(job) {
      yield say(day(10, 10, 2), 'Good morning! Two bathrooms, walls and ceilings', '¡Buenos días! Dos baños, paredes y techos');
      yield say(day(10, 10, 9), 'Rita Moss, 15 Elm Court', 'Rita Moss, 15 Elm Court');
      yield* books(job, day(10, 12, 30));
      yield done(job);
      yield { at: day(1, 9, 48), do: 'pay' };
    } },
    { phone: '555-0124', *play(job) {
      yield say(day(9, 16, 20), 'Hi, I need one bedroom painted, with the ceiling', 'Hola, necesito pintar un cuarto, con el techo');
      yield say(day(9, 16, 31), 'Ruth Cole, 9 Rowan Close', 'Ruth Cole, 9 Rowan Close');
      yield* books(job, day(9, 17, 10));
      yield done(job);
      yield { at: (job().done ?? now) + 14 * HOUR, do: 'pay' };
      yield say(ago(41), 'Hi, I just saw that your painters left a stain on my carpet', 'Hola, acabo de ver que sus pintores me mancharon la alfombra');
    } },
    { phone: '555-0125', *play(job) {
      yield say(day(8, 11, 15), 'Can you paint our dining room? Ceiling too', '¿Pueden pintar nuestro comedor? También el techo');
      yield say(day(8, 11, 21), 'Helen Cho, 27 Orchard Lane', 'Helen Cho, 27 Orchard Lane');
      yield* books(job, day(8, 14, 2));
      yield done(job);
    } },
    { phone: '555-0126', *play(job) {
      yield say(day(4, 15, 5), 'Hi, I need a quote for a kitchen and a hallway', 'Hola, quiero una cotización para una cocina y un pasillo');
      yield say(day(4, 15, 12), 'No ceilings. Sam Ortiz, 402 Bay Street', 'Sin techos. Sam Ortiz, 402 Bay Street');
      void job;
      yield say(day(3, 10, 30), 'Thanks, but we went with someone else', 'Gracias, pero ya contraté a otro');
    } },
    { phone: '555-0127', *play(job) {
      yield say(day(3, 9, 33), 'We need 3 offices and a hallway painted, walls only', 'Necesitamos pintar 3 oficinas y un pasillo, solo paredes');
      yield say(day(3, 9, 40), 'Omar Haddad, 221 Mill Street', 'Omar Haddad, 221 Mill Street');
      yield settle(day(3, 9, 58), { how: 'approve' });
      yield { at: day(3, 13, 15), do: 'tap', tap: { k: 'accept', version: job().quote?.version ?? 1 }, text: YES };
      yield say(day(3, 13, 21), 'In two weeks is better for us', 'En dos semanas nos queda mejor');
      yield* chooses(job, day(3, 13, 21));
    } },
    { phone: '555-0128', *play(job) {
      yield say(day(2, 17, 2), 'Hello! A bathroom and a hallway, please', '¡Hola! Un baño y un pasillo, por favor');
      yield say(day(2, 17, 6), 'No, just the walls', 'No, solo las paredes');
      yield say(day(2, 17, 11), 'Grace Kim, 17 Willow Crescent', 'Grace Kim, 17 Willow Crescent');
      yield* books(job, day(2, 18, 20), later);
    } },
    { phone: '555-0129', *play() {
      yield say(day(1, 11, 24), 'Do you paint kitchen cabinets? I have 22 doors', '¿Pintan gabinetes de cocina? Tengo 22 puertas');
      yield say(day(1, 11, 30), 'Priya Raman, 1220 Harbor Road', 'Priya Raman, 1220 Harbor Road');
      yield settle(day(1, 11, 52), { how: 'approve' });
    } },
    { phone: '555-0130', *play(job) {
      yield say(ago(318), 'Hi, two bedrooms with ceilings', 'Hola, dos cuartos con techos');
      yield say(ago(311), 'Lucía Herrera, 34 Juniper Way', 'Lucía Herrera, 34 Juniper Way');
      yield settle(ago(290), { how: 'approve' });
      yield { at: ago(204), do: 'tap', tap: { k: 'accept', version: job().quote?.version ?? 1 }, text: YES };
    } },
    { phone: '555-0131', *play() {
      yield say(ago(186), 'How much for two bedrooms and the living room? Are you insured?', '¿Cuánto cobran por dos cuartos y la sala? ¿Tienen seguro?');
    } },
    { phone: '555-0132', *play() {
      yield say(ago(74), 'Hello, I want to paint the outside of my house. Elena Soto, 5 Lakeview Drive', 'Hola, quiero pintar la casa por fuera. Elena Soto, 5 Lakeview Drive');
    } },
    { phone: '555-0133', *play() {
      yield say(ago(58), 'My front door needs paint', 'Mi puerta principal necesita pintura');
      yield say(ago(54), 'Kevin Oduya, 1408 Marine Drive', 'Kevin Oduya, 1408 Marine Drive');
    } },
    { phone: '555-0134', *play() {
      yield say(ago(27), 'Can you stain our deck? It is 12 by 20 feet', '¿Pueden dar tinte a nuestra terraza de madera? Mide 12 por 20 pies');
      yield say(ago(23), 'Marcus Hale, 890 Cedar Hill Road', 'Marcus Hale, 890 Cedar Hill Road');
    } },
    { phone: '555-0135', *play() {
      yield say(ago(11), 'Hi, this is Tom Becker. I want to paint my living room. Do you have photos of other jobs?', 'Hola, soy Tom Becker. Quiero pintar mi sala. ¿Tienen fotos de otros trabajos?');
    } },
  ];
}
