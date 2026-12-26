import type { Lang } from '@operations/engine';

/** Phones write curly quotes by themselves. */
export const straight = (text: string): string => text.replace(/[’‘`´]/g, "'").replace(/[“”«»]/g, '"');
/** Every little picture, with the invisible signs that join them. */
export const faceless = (text: string): string => text.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}\u200d\ufe0f\u20e3]/gu, ' ');

/** Lower case, without accents and with one kind of quote. Every rule reads this, and never the original. A picture that says something becomes its word. */
export const norm = (text: string): string =>
  straight(faceless(text.replace(/[👍👌✅🙌💯🆗]/gu, ' ok ').replace(/[👎❌🚫]/gu, ' no ').replace(/[🙏❤😊🤗]/gu, ' thanks ')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')).replace(/\s+/g, ' ').trim();

const NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  both: 2, couple: 2, pair: 2, dozen: 12, single: 1,
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
  ambos: 2, ambas: 2, par: 2, docena: 12, solo: 1, sola: 1,
};

/** "3", "three", "tres", "2.5". Half a bathroom is another room to paint, so halves go up. */
export function number(word: string): number | null {
  if (/^\d{1,5}([.,]5)?$/.test(word)) return Math.ceil(Number(word.replace(',', '.')));
  return NUMBERS[word] ?? null;
}

const EN = /\b(tell|me|give|show|send|call|make|get|from|if|but|so|or|was|were|they|he|she|them|us|our|who|why|where|which|could|should|did|don't|doesn't|isn't|i'll|i'd|i've|let|let's|an|about|one|two|three|four|five|rooms?|bathrooms?|living|dining|doors?|price|quote|cost|discount|help|today|tomorrow|next|week|the|is|are|do|does|you|i|i'm|my|for|how|much|what|when|can|want|need|hi|hello|yes|please|thanks|thank|with|it|in|on|at|and|have|we|your|that|this|would|like|just|too|also|bedrooms?|kitchen|paint(ed|ing)?|walls|ceilings?|work|works|sounds|good|sure|great|not|any|there|will|to|of|house)\b/g;
const ES = /\b(que|el|la|lo|los|las|un|una|de|del|en|por|para|se|cuanto|cuesta|quiero|hola|si|mi|es|con|puedo|pueden|tienen|gracias|manana|necesito|ustedes|cuando|donde|bueno|dale|esta|hay|soy|ya|al|y|cuartos?|cocina|sala|bano|pint(ar\w*|en|an|ura\w*|or\w*|o)|busc\w+|paredes|techos?|tambien|solo|todo|toda|casa|claro|perfecto|listo|buen[oa]s?|dias|tardes|favor|me|te|le|nos|como|cual|quien|estan|son|tengo|quisiera|gustaria|sigamos|acepto|ayuda|precio|cotizacion|descuento|direccion|calle|hoy|semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|uno|dos|tres|cuatro|cinco|pared|puertas?|fachada|persona|dime|puede|podria|hacen|tiene|cobran|sale|prueba)\b/g;

/** In which language it is written, or nothing when it could be both: "ok", "3", "no". */
export function languageOf(text: string): Lang | undefined {
  const plain = norm(text);
  const es = (plain.match(ES)?.length ?? 0) + (/[¿¡ñ]/i.test(text) ? 2 : 0) + (/[áéíóú]/i.test(text) ? 1 : 0);
  const en = plain.match(EN)?.length ?? 0;
  return es > en ? 'es' : en > es ? 'en' : undefined;
}

/** One letter wrong, missing, more, or two that changed places. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = (s: string, from: number): string => s.slice(from);
  return rest(a, i + 1) === rest(b, i + 1) || rest(a, i + 1) === rest(b, i) || rest(a, i) === rest(b, i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2));
}

/** Good words that are one letter away from a word of the trade. */
const RIGHT = new Set('cuanto cuanta cuantos cuantas cuatro cuadro cuadros painter painters paints pintas pintan pintor pintores pinten puestas techo hecho hechos giving dinner diving'.split(' '));

/** Corrects the words of the trade that are written in a hurry: "bedrom", "celings", "cocnia". */
export function corrected(plain: string, words: readonly string[]): string {
  return plain.replace(/[a-z]{6,}/g, (word) => {
    if (words.includes(word) || RIGHT.has(word)) return word;
    return words.find((known) => known[0] === word[0] && near(word, known)) ?? word;
  });
}
