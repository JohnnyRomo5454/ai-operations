import { daysBetween, local, type Ask, type Cents, type Job, type Ms, type PersonWhy, type ReadInput, type Reading, type Slot, type Want } from '@operations/engine';
import { addressIn, nameIn, withoutAddress } from './contact.ts';
import { dateIn } from './dates.ts';
import {
  YES, YES_LATER, RECEIVED, WITH_THEM, WITHOUT_THEM, NO_AT_LAST, YES_AT_LAST, REFUSES, OPINION, UNSURE, ACCEPT, DECLINE, LATER, DISCOUNT, LINES, NEWS,
  VISIT, CANCEL, MOVE, OTHER_TIME, ANY, ORDINAL, PAID, PAY_LATER, STOP, DANGER, PERSON, LEGAL, REFUND, DAMAGE, UGLY, ABOUT_US, COMPLAINT, AFTERWARDS,
  FOR_THE_CREW, ORDER, MORE_WORK, LESS_WORK, TELLS, ROBOT, TRICK, TRYING, OFF_TOPIC, HELLO, THANKS, core, partOf, sentencesOf, type Part,
} from './sayings.ts';
import { corrected, faceless, languageOf, norm, straight } from './text.ts';
import { mentions, readWork, type Words } from './work.ts';

const amountIn = (plain: string): Cents | undefined => {
  const found = /\$ ?(\d[\d,]*(?:\.\d\d)?)|\b(\d[\d,]{2,}(?:\.\d\d)?) ?(?:dollars|bucks|dolares|usd)?\b/.exec(plain.replace(/\b\d{1,2}\s?%/g, ''));
  const digits = found?.[1] ?? found?.[2];
  return digits ? Math.round(Number(digits.replace(/,/g, '')) * 100) : undefined;
};

/** Understands with rules what a customer writes. It is the AI of the demo, and of the tests: always the same answer, and no cost. */
export function makeReader(words: Words): (input: ReadInput) => Reading {
  return ({ company, topics, job, fresh, now }) => {
    const original = straight(fresh.map(({ text }) => text).join('\n'));
    const lang = languageOf(original);
    const asks: Ask[] = [];
    const add = (ask: Ask): void => { if (!asks.some((other) => JSON.stringify(other) === JSON.stringify(ask))) asks.push(ask); };
    const signed = job.quote?.accepted !== undefined;
    const quoted = job.quote?.sent !== undefined && !signed;
    const choosing = signed && !job.visit && job.slots.length > 0;

    if ([norm(original), ...sentencesOf(original).map((sentence) => core(norm(sentence)))].some((text) => STOP.test(text))) return { lang, asks: [{ k: 'stop' }] };

    // The address and the phone numbers go first: their digits say nothing about rooms.
    const asked = job.quote ? null : job.asked;
    const address = addressIn(faceless(original), asked === 'contact' || asked === 'address');
    const nameless = withoutAddress(original, address);
    const name = LATER.test(norm(nameless)) ? undefined : nameIn(faceless(nameless), asked === 'contact' || asked === 'name', address !== undefined);
    const rest = name ? nameless.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ') : nameless;
    const fixed = (text: string): string => words.before.reduce((line, [from, to]) => line.replace(from, to), corrected(norm(text).replace(/\S+@\S+/g, ' ').replace(/(?:\+?\d{1,2}[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]?\d{4}\b|\b\d{3}-\d{4}\b/g, ' '), words.spelling));
    const parts = sentencesOf(rest).map(fixed).filter((text) => text.trim()).map(partOf);
    // The line breaks stay: "no" and then "se puede pagar en dos veces?" is not "no sé".
    const plain = parts.map(({ text }) => text).join('\n');
    // "Please" alone is a yes, and after a question it is only good manners.
    if (parts.length > 1) for (const part of parts) if (/^(?:please|pls|plz|porfa(?:vor|s)?|por favor)[.! ]*$/.test(part.says)) part.yes = false;
    const only = parts.length === 1;
    const bare = core(plain);

    if (TRICK.test(plain)) add({ k: 'trick' });
    if (ROBOT.test(plain)) add({ k: 'robot' });
    const person = personIn(plain, job);
    if (person) add({ k: 'person', why: person });

    // "The key is under the mat": nobody asks for anything, and the crew has to know it.
    const place = job.address !== undefined || address !== undefined;
    const notes = place && !person ? parts.filter(({ text, asking }) => !asking && FOR_THE_CREW.test(text) && !ORDER.test(text)) : [];
    if (notes.length > 0) add({ k: 'note', text: sentencesOf(original).filter((sentence) => FOR_THE_CREW.test(fixed(sentence)) && !ORDER.test(fixed(sentence))).join(' ').slice(0, 300) });

    if (parts.some((part) => !notes.includes(part) && (words.notOurs.test(part.text) || OFF_TOPIC.test(part.text)))) add({ k: 'not_ours' });

    // What they want to paint.
    const want: Want = { items: [], flags: {}, other: [], vague: false };
    const upset = person === 'damage' || person === 'complaint' || person === 'legal' || person === 'refund';
    // Once there is a quote, "the kitchen is small" asks for no kitchen. When it is accepted, only what sounds like more work does.
    const work = parts.filter((part) => !notes.includes(part));
    const about = work.filter(({ text, says, asking }) => {
      if (!job.quote || MORE_WORK.test(text)) return true;
      return signed ? says.split(' ').length <= 5 && !TELLS.test(text) : asking || !TELLS.test(text) || LESS_WORK.test(text);
    }).map(({ text }) => text).join('\n');
    const spoken = asks.some(({ k }) => k === 'trick') ? about.replace(TRICK, ' ') : about;
    if (!upset) readWork(spoken, parts, want, job, words, company);

    // Yes and no, to what the assistant asked.
    const unsure = UNSURE.test(plain);
    // If they change their mind in the same breath, the last word counts.
    const last = parts.findLast(({ yes, no }) => yes || no);
    const yes = last?.yes ?? false;
    const no = last?.no ?? false;
    const flag = asked && asked in words.flags ? asked : null;
    if (flag && !upset) {
      // "Only in the bedrooms", when there is nothing else than bedrooms, is a yes.
      const only = /\b(?:only|just|solo|solamente|nada mas) (?:in|on|en|for|para) /.test(bare) && job.want.items.every(({ id }) => words.items[id]?.test(plain));
      if (only) {
        want.flags[flag] = true;
        want.items = want.items.filter(({ qty }) => qty !== null);
      }
      else if (want.flags[flag] === undefined) {
        let answer: boolean | undefined;
        for (const { says, yes: agreed, no: refused } of parts) {
          if (UNSURE.test(says)) answer = undefined;
          else if (agreed || WITH_THEM.test(says) || YES_AT_LAST.test(says)) answer = true;
          else if (refused || WITHOUT_THEM.test(says) || NO_AT_LAST.test(says)) answer = false;
        }
        if (answer !== undefined) want.flags[flag] = answer;
      } else if (no && want.flags[flag] && !/\b(?:but|pero)\b/.test(bare)) want.flags[flag] = false;
      if (want.flags[flag] === undefined && (unsure || /\b(?:how much|cuanto|extra|price|precio|cost)\b/.test(plain))) add({ k: 'topic', id: 'prices' });
    } else if (unsure && !job.quote && asked) add({ k: 'later' });

    const gives = want.items.length > 0 || want.other.length > 0 || want.vague || Object.keys(want.flags).length > 0;

    // The date.
    if (choosing && !person) {
      // "Do you work on Saturdays?" chooses nothing.
      const days = parts.filter(({ text, says, asking }) => !(asking && /\b(?:do|does|are|can|could|trabajan|abren|pueden)\b/.test(says) && topicOf(text, words, false) === 'hours'));
      const slot = slotIn(days, job.slots, now, company.timeZone);
      if (slot) add(slot);
      else if (OTHER_TIME.test(plain) || MOVE.test(plain)) add({ k: 'when' });
      else if (yes && job.slots.length === 1 && job.slots[0]) add({ k: 'slot', start: job.slots[0].start });
      else if (yes && !THANKS.test(plain)) add({ k: 'when' });
    } else if (job.visit && !job.done && !person) {
      if (CANCEL.test(plain)) add({ k: 'cancel' });
      else if (VISIT.test(plain)) add({ k: 'visit' });
      else if (MOVE.test(plain) || OTHER_TIME.test(plain)) {
        const when = dateIn(plain, now, company.timeZone);
        add({ k: 'move' });
        if (when) add({ k: 'when', ...(when.weekday === undefined ? { from: when.at, exact: when.exact } : { weekday: when.weekday, from: when.at }) });
      }
    } else if (CANCEL.test(plain) && !/\bpolicy\b|\bpolitica\b|\bif i\b|\bsi cancelo\b/.test(plain)) add({ k: 'cancel' });

    if (parts.some(({ says }) => PAID.test(says))) add({ k: 'paid' });
    if (NEWS.test(plain) && !person) add({ k: 'news' });
    if (job.quote && LINES.test(plain) && !person) add({ k: 'lines' });

    // The quote that they have in front.
    const percent = /\b(\d{1,2}) ?(?:%|percent|por ?ciento)/.exec(plain);
    const cheaper = DISCOUNT.test(plain) || (quoted && percent !== null);
    // "Ok, when do you start?" is a yes. "Yes, one question: do you move the furniture?" is not one yet.
    const received = THANKS.test(plain) && RECEIVED.test(plain.replace(HELLO, ''));
    const agrees = !received && parts.some(({ text, says, yes: agreed, asking }) => !REFUSES.test(text) && (ACCEPT.test(text) || ((agreed || YES_LATER.test(says)) && !asking) || (YES.test(text.replace(HELLO, '')) && topicOf(text, words, false) === 'dates')));
    if (cheaper && flag) add({ k: 'topic', id: 'prices' });
    else if (cheaper && !signed) add({ k: 'discount', ...(percent ? { percent: Number(percent[1]) } : quoted && amountIn(plain) !== undefined ? { amount: amountIn(plain) } : {}) });
    const later = LATER.test(plain) || (unsure && (quoted || choosing)) || parts.some(({ text, says, asking }) => (LATER.test(says) && (only || says.length > 5)) || (job.invoice !== undefined && PAY_LATER.test(text) && !asking));
    const declines = DECLINE.test(plain) || (quoted && no && !gives && !later && (last?.says.split(' ').length ?? 0) <= 4);
    if (later && !asks.some(({ k }) => k === 'slot' || k === 'when')) add({ k: 'later' });
    else if (asks.some(({ k }) => k === 'cancel')) { /* It says it all. */ }
    else if (declines && !asked && !cheaper) add({ k: 'decline' });
    else if (declines && DECLINE.test(plain) && asked && !(asked in words.flags)) add({ k: 'decline' });
    else if (!signed && job.quote && !cheaper && !person && !gives && agrees && !no) add({ k: 'accept' });

    // Questions, one by one.
    for (const sentence of sentencesOf(original)) {
      const line = fixed(sentence);
      const { says: said, asking } = partOf(line);
      const short = said.split(' ').length <= 3;
      if (!asking && !short && !OPINION.test(line)) continue;
      const own = learned(line, topics);
      if (own) { add({ k: 'topic', id: own }); continue; }
      // While an extra is asked, its price is a question. For a room it is not: the answer is the quote.
      const topic = topicOf(line, words, flag ? Object.values(words.items).some((rule) => rule.test(line)) : gives || mentions(line, words));
      if (topic && (topic !== 'prices' || (!cheaper && !job.quote)) && (topic !== 'hours' || !asks.some(({ k }) => k === 'visit'))) { add({ k: 'topic', id: topic }); continue; }
      // Without its sign, "es para una oficina" is not a question.
      if (!asking || /^como (?:unas?|unos|\d)/.test(said) || (!line.includes('?') && /^(?:es|son|esta|estan|hay)\b/.test(said))) continue;
      const known = [ROBOT, TRICK, PERSON, LEGAL, REFUND, DAMAGE, COMPLAINT, DISCOUNT, CANCEL, MOVE, OTHER_TIME, LATER, PAID, NEWS, VISIT, LINES, words.notOurs, ACCEPT, OFF_TOPIC].some((rule) => rule.test(line)) || (percent !== null && cheaper) || mentions(line, words) || (choosing && dateIn(line, now, company.timeZone) !== null) || /\bhow much\b|\bcuanto\b/.test(line) || (gives && /\b(?:ballpark|estimate|quote|price|cost|cotizacion|presupuesto|precio|costo)\b/.test(line));
      const only = said.replace(/[^a-z0-9]+/g, ' ').trim();
      const polite = /^(?:why|por que|para que|what (?:do|info|information) (?:you|do you) need|que (?:necesit\w+|datos)\b.*|what (?:do )?you need\b.*|how are you|how is it going|how s it going|hows it going|como esta[ns]?|que tal|todo bien|you there|are you there|anyone there|anybody there|hay alguien|estan ahi|me (?:pueden|puedes) ayudar|can you help(?: me)?|could you help(?: me)?|what|que|como|ok|sorry|perdon|can i get a quote|(?:me )?(?:pueden|puedes) (?:dar|hacer) una cotizacion|(?:do|can|could) you (?:guys )?(?:do |also )?(?:paint|painting|interiors?|residential|commercial)(?: (?:interiors?|houses?|homes?|apartments?|jobs?|painting|work|inside))*|(?:ustedes )?(?:pintan|hacen|pueden pintar)(?: (?:casas|interiores|departamentos|apartamentos|oficinas|trabajos de pintura|pintura|por dentro))*)$/.test(only);
      if (!known && !polite && only.split(' ').length >= 2 && !(name && norm(sentence).includes(norm(name)))) add({ k: 'unknown', text: sentence.trim().slice(0, 300) });
    }

    // They say that they prefer not to give the address: that is asking why it is needed.
    if ((asked === 'contact' || asked === 'address' || asked === 'name') && !name && !address && parts.some(({ says }) => /\bi(?:'d| would) rather not\b|\bprefiero no\b|^(?:why|what for|por que|para que)[?! ]*$/.test(says))) add({ k: 'topic', id: 'why' });

    const nothing = asks.length === 0 && !gives && !name && !address;
    if (nothing && THANKS.test(plain)) add({ k: 'thanks' });
    else if (nothing && !asked && ((yes && bare.split(' ').length < 5) || (ACCEPT.test(plain) && (job.quote !== undefined || !/\binteres/.test(plain))) || /\bsee you\b|\bnos vemos\b|\bgot it\b|\bentendido\b|\bunderstood\b|\b(?:looks?|looking|came out|turned out) (?:so |really |very )?(?:great|good|amazing|beautiful|perfect|fantastic|awesome|wonderful|lovely|nice)\b|\bqued(?:o|aron) (?:muy |super |re )?(?:perfect\w+|bien|lind\w+|genial\w*|excelentes?|hermos\w+|bonit\w+|precios\w+|increibles?|espectacular\w*|padres?|chever\w*)\b/.test(plain))) add({ k: 'fine' });
    else if (nothing && (plain.replace(HELLO, '').trim() === '' || TRYING.test(bare))) add({ k: 'hello' });
    else if (nothing && !job.quote && (HELLO.test(plain) || /\binteres(?:a|ted)\b|\bquote\b|\bestimate\b|\bcotiza\w*\b|\bpresupuesto\b|\bpaint\w*\b|\bpint\w+\b|\bhelp\b|\bayuda\w*\b|\bquestion\b|\b(?:consulta|pregunta|duda)\b/.test(plain))) add({ k: 'hello' });
    // With a date, what is not a question is probably for the crew: a person reads it.
    else if (nothing && job.visit && lang && bare.split(' ').length >= 4) add({ k: 'note', text: original.slice(0, 300) });
    else if (nothing) add({ k: 'unclear' });
    return { lang, name, address, want: gives ? want : undefined, asks };
  };
}

function personIn(plain: string, job: Job): PersonWhy | null {
  if (LEGAL.test(plain)) return 'legal';
  if (REFUND.test(plain)) return 'refund';
  if (DAMAGE.test(plain)) return 'damage';
  const ugly = plain.split('\n').some((line) => UGLY.test(line) && (job.visit !== undefined || ABOUT_US.test(line)));
  if (COMPLAINT.test(plain) || ugly || (job.done !== undefined && AFTERWARDS.test(plain))) return 'complaint';
  if (DANGER.test(plain)) return 'asked';
  // "Is this a real person?" is a question, and it has an answer.
  if (PERSON.test(ROBOT.test(plain) ? plain.replace(/\b(?:a |una )?(?:real|actual|live)? ?(?:person|human|persona|humano)(?: real)?\b/g, ' ') : plain)) return 'asked';
  return null;
}

/** The first topic that this question is about. A price is only a topic when there is nothing to put a price to. */
function topicOf(line: string, words: Words, quoting: boolean): string | null {
  for (const [id, rule] of words.topics) {
    if (!rule.test(line)) continue;
    // Painting the furniture is work, and not a question about moving it.
    if (id === 'furniture' && words.other.some(([other]) => other.test(line))) return null;
    if (id === 'prices' && quoting) return null;
    return id;
  }
  return null;
}

const FILLER = new Set('the a an do does did you your i my we our is are can could will would have has it that this for of to in on at and or with what when where who why how much many el la los las un una de del en por para con que cual como cuando donde quien ustedes tu su mi me nos se y o es son hay tienen tiene pueden puede hacen hace please favor also tambien'.split(' '));
const stems = (text: string): string[] => norm(text).split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !FILLER.has(word)).map((word) => word.slice(0, 5));

/** A question that the owner already answered: it has almost the same words that say something. */
function learned(line: string, topics: ReadInput['topics']): string | null {
  const here = new Set(stems(line));
  for (const topic of topics) {
    if (!topic.learned) continue;
    const there = stems(topic.name.en);
    const same = there.filter((word) => here.has(word)).length;
    if (there.length > 0 && same / there.length >= 0.7) return topic.id;
  }
  return null;
}

/** Which of the times that they have in front they choose, or what other day they want. */
function slotIn(days: readonly Part[], slots: readonly Slot[], now: Ms, zone: string): Ask | null {
  const said = days.map(({ text }) => text).join(' ');
  const bare = core(said);
  // "I can't do Wednesday, Friday works": the day that they cannot is not the one that they want.
  const parts = said.split(/[,;.!?]| (?:but|pero|y|and) /);
  const good = parts.filter((part) => !(/\b(?:can't|cannot|can not|won't|doesn't|isn't|no|imposible|too (?:soon|early|late|far)|(?:muy|demasiado) (?:pronto|temprano|tarde|lejos))\b/.test(part) && !/\bno (?:hay )?problem|\bno (?:hay|tengo) problema/.test(part) && dateIn(part, now, zone) !== null)).join(', ');
  const plain = dateIn(good, now, zone) !== null ? good : said;
  const rest = plain === said ? bare : plain;
  const when = dateIn(plain, now, zone);
  const never = /\b(?:not|no|except|but not|anything but|any day but|menos|excepto|salvo) (?:on |the |el |los )?(?=\w)/.test(rest) && !/\b(?:not|no) (?:until|before|till|antes|hasta|problem|hay)\b/.test(rest) && !/\bno hay\b/.test(rest);
  if (when && never) return { k: 'when' };
  if (when) {
    // They may answer days later: "Wednesday" is not the one that is gone.
    const same = slots.filter(({ start }) => start > now).find(({ start }) => (when.at !== undefined && daysBetween(when.at, start, zone) === 0) || (when.at === undefined && when.weekday !== undefined && local(start, zone).weekday === when.weekday));
    if (same) return { k: 'slot', start: same.start };
    return { k: 'when', ...(when.weekday === undefined ? {} : { weekday: when.weekday }), ...(when.at === undefined ? {} : { from: when.at }), ...(when.exact ? { exact: true } : {}) };
  }
  if (OTHER_TIME.test(plain)) return { k: 'when' };
  for (const [index, rule] of ORDINAL.entries()) {
    const slot = index === 2 ? slots.at(-1) : slots[index];
    if (slot && days.some(({ says }) => rule.test(says))) return { k: 'slot', start: slot.start };
  }
  const first = slots[0];
  return first && ANY.test(plain) ? { k: 'slot', start: first.start } : null;
}
