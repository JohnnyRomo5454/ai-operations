import { norm } from './text.ts';

/** The name and the address, out of what somebody writes in a hurry. */

const WAY_EN = '(?:street|str|st|avenue|ave|av|road|rd|drive|dr|lane|ln|court|ct|way|boulevard|blvd|place|pl|terrace|ter|circle|cir|crescent|cres|highway|hwy|trail|trl|parkway|pkwy|square|sq|loop|row|close|mews|alley|broadway)(?!\\s*(?:ft|feet|foot|met))';
const UNIT = '(?:[, ]+(?:#|apt\\.?|apartment|unit|suite|ste\\.?|depto\\.?|dpto\\.?|piso|casa|lote|villa|int\\.?)\\s?#?[\\w-]{1,8})?';
const EN = new RegExp(`\\b\\d{1,6}(?:-?[a-z])?(?:[ -]?1/2)?,? (?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\\.? )?(?:[\\p{L}\\d'’.-]+ ){0,4}?${WAY_EN}\\b\\.?(?: (?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\\b\\.?)?${UNIT}`, 'iu');
const ES = new RegExp(`\\b(?:calle|c/|av\\.|avda\\.?|avenida|carrera|cra\\.?|kra\\.?|pasaje|psje\\.?|jir[oó]n|jr\\.|camino|paseo|plaza|urb\\.|urbanizaci[oó]n|urbanizacion|colonia|col\\.|barrio|conjunto|sector|manzana|mz\\.?|kil[oó]metro|km|v[ií]a|callej[oó]n|bulevar|calzada|privada|cerrada|diagonal|transversal)\\s[^,;\\n?!¿¡]{2,60}(?:,\\s?(?:n[°ºo.]*\\s?)?#?\\s?[\\w-]*\\d[\\w-]*)?${UNIT}`, 'iu');
/** When they were asked for it, a number and a word are enough: "1200 Broadway". */
const LOOSE = /\b\d{1,6}[a-z]? [\p{L}][\p{L}\d'’. -]{2,40}/iu;
const TAIL = /\s+(?:and (?:my|i|the|it)|y (?:me|mi|soy|el|la|es|quiero|necesito)|my name|me llamo|mi nombre|name is|i'm|soy|thanks|thank you|gracias|please|por favor|is my|es mi)\b.*$/iu;

export function addressIn(text: string, asked: boolean): string | undefined {
  // What is told about rooms can look like an address: "3 bedrooms and a long hall way".
  const rooms = /\b(?:bed|bath|living|dining|kitchen|room|wall|ceiling|door|cabinet|cuarto|baño|sala|cocina|pared|techo|puerta|sq|feet|foot|day|days|hours?|weeks?|coats?|color)/i;
  // "Calle Roble 45. Los techos también": the period after the number ends the address.
  const found = EN.exec(text)?.[0] ?? ES.exec(text)?.[0].replace(/(\d[\w-]*)\.\s+(?!(?:casa|apto?|apt|depto|departamento|dpto|piso|edif\w*|torre|bloque|mz|manzana|lote|villa|int|unidad)\b)[^]*$/iu, '$1');
  // "Está cerrada con llave" is not a street. Without a number, it is only an address if they were asked for it.
  if (found && (asked || /\d/.test(found)) && (!rooms.test(found) || /\d/.test(found)) && !/^\d+ (?:bed|bath|room|cuarto|baño|sq|square)/i.test(found)) return tidy(found);
  if (!asked) return undefined;
  const loose = LOOSE.exec(text)?.[0];
  return loose && !rooms.test(loose) ? tidy(loose) : undefined;
}

const tidy = (address: string): string => {
  const loud = address === address.toUpperCase() && /[A-Z]{3}/.test(address);
  const clean = (loud ? address.replace(/\p{Lu}{2,}/gu, (word) => word.toLowerCase()) : address).replace(TAIL, '').replace(/\s+/g, ' ').replace(/[\s,.;:-]+$/, '').trim();
  return clean.replace(/(^|[\s-])(\p{Ll})(?=\p{L})/gu, (all, before: string, letter: string, at: number) => (/^(?:de|del|la|las|los|el|y|and|of|the)\b/i.test(clean.slice(at + before.length)) && at > 0 ? all : before + letter.toUpperCase()));
};

export const withoutAddress = (text: string, address: string | undefined): string => {
  if (!address) return text;
  const at = text.toLowerCase().indexOf(address.toLowerCase().slice(0, 8));
  return at < 0 ? text : `${text.slice(0, at)} \n ${text.slice(at + address.length)}`;
};

const WORD = "[\\p{L}][\\p{L}'’.-]*";
const NAMED = `\\s+(${WORD}(?:\\s${WORD}){0,4})`;
const SAID = new RegExp(`\\b(?:(?:my |the )?name(?:'s| is)|name[:=]|me llamo|mi nombre es|nombre[:=]|a nombre de)${NAMED}`, 'iu');
/** "It's" can also be about the price: here it is only a name if they were asked for it, or if it looks like one. */
const MAYBE = new RegExp(`\\b(?:i am|i'm|this is|it's|its|soy|aqu[ií]|habla)${NAMED}`, 'iu');
/** Words that are never the name of somebody. */
const NEVER = new Set(('a an the my your our his her their this that these those here there i you he she it we they me him us them yes yeah no not ok okay sure please thanks thank hi hello hey good morning afternoon evening and or but so if because with without for from to of in on at by about ' +
  'is are was were be been am do does did have has had can could will would should may might must need needs want wants looking interested trying calling texting writing asking wondering hoping planning thinking getting going moving selling buying renting ready happy sorry late busy home done fine great perfect available free new old just only also too very really still already now later today tomorrow what when where who why how which much many ' +
  'tell give send said told already again next soon after before give paint painting painted painter quote estimate price cost bedroom bedrooms bathroom kitchen living dining room rooms wall walls ceiling ceilings door doors house apartment condo address name street avenue road drive lane phone number ' +
  'el la los las un una unos unas mi mis tu tus su sus este esta eso esa aqui ahi yo ella nosotros ellos si claro bueno buenos buenas dias tardes noches hola gracias favor y o pero porque con sin para por de del en al que cual cuando donde quien como cuanto cuanta cuantos ' +
  'doy paso mando envio digo dije despues luego ahora dame te le les nos lo es son esta estan era fui ser soy tengo tiene necesito necesita quiero quiere quisiera busco buscando interesado interesada alergico alergica cliente dueno duena pintar pintura pinten cuarto cuartos bano banos cocina sala comedor pasillo pared paredes techo techos puerta puertas casa departamento apartamento direccion nombre calle avenida telefono numero listo lista solo tambien ya nuevo nueva vecino vecina ' +
  'private personal confidential secret expensive cheap urgent big small huge large little far close near complicated confusing important necessary required wrong weird strange silly safe difficult hard easy flexible allergic retired married curious confused tired sick away driving working more less better worse too enough interested ' +
  'privado privada personal secreto caro cara barato barata urgente grande pequeno pequena lejos cerca complicado complicada dificil facil importante necesario obligatorio raro extrano flexible jubilado jubilada casado casada curioso mejor peor mas menos mucho poco muy demasiado ' +
  'monday tuesday wednesday thursday friday saturday sunday lunes martes miercoles jueves viernes sabado domingo ai robot bot human person persona humano').split(' '));

/** `beside` is for who gives the name with the address without being asked: "Ben Walsh, 77 Mill Street". */
export function nameIn(text: string, asked: boolean, beside = false): string | undefined {
  const maybe = MAYBE.exec(text)?.[1];
  const written = maybe && (asked || (/^\p{Lu}/u.test(maybe) && text !== text.toUpperCase())) ? maybe : undefined;
  const said = SAID.exec(text)?.[1] ?? /\b[Nn]ame ((?:\p{Lu}[\p{L}'’-]+ ?){1,3})/u.exec(text)?.[1] ?? written;
  const named = said && nameFrom(said, false);
  if (named) return named;
  if (!asked && !beside) return undefined;
  for (const part of text.split(/[\n,;.!?()]+|\s[-–—]\s|\b(?:at|en|address(?: is)?|direcci[oó]n(?: es)?)\b/iu)) {
    if (!asked && !/^\s*(?:\p{Lu}[\p{L}'’-]+\s*){2,4}$/u.test(part)) continue;
    const found = nameFrom(part.replace(/^\s*(?:hi|hello|hola|yes|sure|ok|okay|sí|si|claro|and|y|it's|name is|nombre es)\b[\s,:]*/iu, '').replace(/[\s,]+(?:please|pls|thanks|thank you|por favor|porfa|gracias)\s*$/iu, ''), true);
    if (found) return found;
  }
  return undefined;
}

/** From one to four words that could be a name. When it is not clear that it is one, every word has to pass. */
function nameFrom(text: string, all: boolean): string | undefined {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  for (const word of words) {
    const plain = norm(word).replace(/[^a-z']/g, '');
    const joins = /^(?:de|del|la|las|los|van|von|da|dos|di|san)$/.test(plain) && kept.length > 0;
    if (!joins && (plain.length < 2 || NEVER.has(plain) || !/^[\p{L}][\p{L}'’.-]*$/u.test(word))) {
      if (all) return undefined;
      break;
    }
    kept.push(word);
    // "It's Dana. Something came up": the period ends the name, unless it is a title or an initial.
    if (word.endsWith('.') && plain.length > 3) break;
  }
  while (kept.length > 0 && /^(?:de|del|la|las|los|van|von|da|dos|di|san)$/i.test(kept.at(-1) ?? '')) kept.pop();
  if (kept.length === 0 || kept.length > 6 || (all && kept.join('').length > 40)) return undefined;
  return kept.map((word) => (word === word.toLowerCase() || (word === word.toUpperCase() && word.length > 2) ? (/^(?:de|del|la|las|los|van|von|da|dos|di)$/i.test(word) ? word.toLowerCase() : word.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_all, before: string, letter: string) => before + letter.toUpperCase())) : word)).join(' ').replace(/[.'’-]+$/, '');
}
