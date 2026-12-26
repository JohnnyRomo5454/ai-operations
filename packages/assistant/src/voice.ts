import { describe, HOUR, itemOf, money, type Company, type Job, type Lang, type Line, type Ms, type Slot, type Topic, type Voice, type Want } from '@operations/engine';
import { atHour, dayAndMonth, longDate, weekdayName } from './dates.ts';

export const invoiceName = (number: number): string => `#${number}`;

/** The answer of the company to a topic, with the prices of its list. */
export function topicText(topic: Topic, company: Company, lang: Lang): string {
  return topic.answer[lang].replace(/\{(\w+)\}/g, (all, id: string) => {
    const item = itemOf(company, id);
    return item ? money(item.cents) : all;
  });
}

type About = { job: Job; company: Company; topics: readonly Topic[]; now: Ms; lang: Lang };
type Say<K extends Line['say']> = (line: Extract<Line, { say: K }>, about: About, all: readonly Line[]) => string;
type Phrases = { [K in Line['say']]: Say<K> };

const list = (parts: readonly string[], or: string): string => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} ${or} ${parts.at(-1)}`);
const first = (name: string | undefined): string => name?.split(' ')[0] ?? '';
const named = (job: Job): string => (job.name ? `, ${first(job.name)}` : '');
const hi = (word: string, { name }: Job): string => (name ? `${word} ${first(name)}` : word);
const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const nothingYet = (want: Want): boolean => want.items.length === 0 && want.other.length === 0;

/** The question on its own, as this company asks it. */
function questionText(what: string, { job, company, lang }: About): string {
  if (what.startsWith('many:')) {
    const item = itemOf(company, what.slice(5));
    const things = item?.name[lang][1] ?? '';
    return item?.howMany?.[lang] ?? (lang === 'en' ? `How many ${things} are there?` : `¿Cuántos ${things} son?`);
  }
  const own = company.questions[what]?.ask[lang];
  if (own) return own;
  if (what === 'name') return lang === 'en' ? 'And what’s your name?' : '¿Y cuál es tu nombre?';
  if (what === 'address') return lang === 'en' ? `What’s the address of the job${named(job)}?` : `¿Cuál es la dirección del trabajo${named(job)}?`;
  return lang === 'en' ? 'What’s your name, and the address of the job?' : '¿Cuál es tu nombre y la dirección del trabajo?';
}

/** While one extra is asked, the others are not told: "with trim. Should we paint the ceilings too?" says two things at once. */
const asking = (what: string, want: Want, { company }: About): Want => (company.questions[what]?.yes ? { ...want, flags: {} } : want);

/** Without the comma of the English dates: in a list, it would separate the day from its number. */
const days = (slots: readonly Slot[], { company, lang }: About): string => list(slots.map(({ start }) => (lang === 'en' ? longDate(start, company.timeZone, lang).replace(',', '') : `el ${longDate(start, company.timeZone, lang)}`)), lang === 'en' ? 'or' : 'o');
const hour = (slots: readonly Slot[], { company, lang }: About): string => atHour(slots[0]?.start ?? 0, company.timeZone, lang);

const EN: Phrases = {
  hello: (_line, { job, company }, all) => (all.some(({ say }) => say === 'robot') ? `${hi('Hi', job)}!` : `${hi('Hi', job)}! I’m the AI assistant at ${company.name}.`),
  ask: ({ what, want, again }, about) => {
    const ask = questionText(what, about);
    if (again || nothingYet(want)) return ask;
    const it = describe(asking(what, want, about), about.company, 'en');
    return what === 'contact' || what === 'name' || what === 'address' ? (about.job.name || about.job.address ? ask : `Got it: ${lower(it)}. ${ask}`) : what.startsWith('many:') ? ask : `I can write you a quote for ${lower(it)}. ${ask}`;
  },
  topic: ({ id }, { topics, company }) => { const topic = topics.find((one) => one.id === id); return topic ? topicText(topic, company, 'en') : ''; },
  checking: (_line, { job }) => `Thanks${named(job)}. Your quote is ready. Someone here checks it before it goes out, and you’ll get it in this chat.`,
  still_checking: () => 'Someone is still checking your quote. I’ll send it here as soon as it’s approved.',
  quote: ({ total, want, until, changed }, { job, company }) => `${changed ? 'Here is your new quote' : 'Here is your quote'}${named(job)}: ${lower(describe(want, company, 'en'))}, ${money(total)} before tax. It’s good until ${dayAndMonth(until, company.timeZone, 'en')}. Shall we go ahead?`,
  quote_again: () => 'That was an older version of your quote. This is the current one.',
  expired: ({}, { company }) => `That quote is more than ${company.quoteDays} days old, so I’m writing you a new one with today’s prices.`,
  times: ({ days: n, slots, full, first: isFirst, yes }, about) => yes ? `Yes, ${days(slots, about)} is free, ${hour(slots, about)}. Shall I book it?` : `${full ? 'That day isn’t free. The closest ones are' : isFirst ? `Great${named(about.job)}! It takes ${n === 1 ? 'one day' : `${n} days`} of work. The crew can start on` : 'The crew can also start on'} ${days(slots, about)}, ${hour(slots, about)}. Which day works for you?`,
  taken: ({ slots }, about) => `Somebody just took that day, sorry. The crew can start on ${days(slots, about)}, ${hour(slots, about)}. Which one works for you?`,
  booked: ({ slot }, { job, company, now }) => `You’re booked${named(job)}: ${longDate(slot.start, company.timeZone, 'en')}, ${atHour(slot.start, company.timeZone, 'en')}${job.address ? `, at ${job.address}` : ''}.${slot.start - now > 30 * HOUR ? ' I’ll write to you the day before.' : ''}`,
  visit: ({ slot }, { job, company }) => `The crew comes on ${longDate(slot.start, company.timeZone, 'en')}, ${atHour(slot.start, company.timeZone, 'en')}${job.address ? `, to ${job.address}` : ''}.`,
  moving: () => 'Of course, let’s find another day.',
  which_day: () => 'Which day would you like? Tell me a day of the week, or a date, and I’ll look.',
  visit_soon: ({ slot }, { job, company }) => `${hi('Hi', job)}. A reminder: the crew arrives tomorrow, ${weekdayName(slot.start, company.timeZone, 'en')}, ${atHour(slot.start, company.timeZone, 'en')}. If something changes, tell me here.`,
  invoice: ({ number, total }, { job }) => `The work is done${named(job)}. This is invoice ${invoiceName(number)}, for ${money(total)}. You can pay it right here.`,
  paid: ({ total }, { job }) => `We got your payment of ${money(total)}. Thank you${named(job)}!`,
  pay: ({ number, total }) => `You can pay invoice ${invoiceName(number)}, for ${money(total)}, right here.`,
  nudge: ({ about, last, number }, context) => {
    const { job, company } = context;
    const dear = hi('Hi', job);
    if (about === 'question') return last ? `${dear}, this is the last time I’ll ask. If you still want the quote, just answer here: ${lower(questionText(job.asked ?? 'work', context))}` : `${dear}, I only need one thing to write your quote. ${questionText(job.asked ?? 'work', context)}`;
    if (about === 'quote') return last ? `${dear}, this is the last time I’ll ask. Your quote is good until ${dayAndMonth(job.quote?.until ?? 0, company.timeZone, 'en')}: if you want to go ahead, just answer here.` : `${dear}, did you have a chance to look at the quote? If you have a question, ask me here.`;
    if (about === 'times') return last ? `${dear}, this is the last time I’ll ask. When you know which day works for you, write it here and I’ll book it.` : `${dear}, we only need a day to start. Which one works for you?`;
    return last ? `${dear}, invoice ${invoiceName(number ?? 0)} is still open. If something is wrong with it, tell me and someone will look at it.` : `${dear}, a reminder: invoice ${invoiceName(number ?? 0)}, for ${money(job.invoice?.total ?? 0)}, is still open. You can pay it here.`;
  },
  person: ({ why }, { job, company }) => {
    const here = 'They’ll write to you here.';
    if (why === 'complaint' || why === 'damage' || why === 'refund') return `I’m very sorry${named(job)}. A person needs to handle this, not me: someone at ${company.name} will write to you here.`;
    if (why === 'unclear') return `I’m not understanding you well, so I’m passing you to a person. ${here}`;
    if (why === 'says_paid') return `Thanks for telling me. I don’t see the payment yet, so a person will check it. ${here}`;
    if (why === 'late_change') return `Your visit is less than a day away, so a person has to make that change. ${here}`;
    if (why === 'more_work') return `Good idea. You already accepted the quote, so a person will see how to add it. ${here}`;
    if (why === 'new_address') return `Got it. You already have a date, so a person will change the address. ${here}`;
    if (why === 'no_times') return `I can’t find a free day, so a person will look for one with you. ${here}`;
    return `Of course. I’m passing you to a person. ${here}`;
  },
  finding_out: () => 'I don’t have that answer, and I don’t want to guess. I’m asking a person, and I’ll write to you here.',
  passing_on: () => 'Thanks. I’ll pass that on to the crew.',
  still_asking: () => 'A person still has to answer that. I’ll write to you here as soon as they do.',
  lines: () => 'Here is your quote again, line by line.',
  fine: () => 'Great! I’m here if you need anything.',
  asking_discount: () => 'I can’t change a price by myself. I’m asking the person in charge, and I’ll write to you here.',
  no_discount: (_line, { job, company }) => `I asked, and this time we can’t lower the price. Your quote stays as it is${job.quote?.until ? `, and it’s good until ${dayAndMonth(job.quote.until, company.timeZone, 'en')}` : ''}.`,
  discount_later: () => 'First I’ll write your quote. If you want to talk about the price after you see it, a person decides that.',
  robot: () => 'Yes, I’m an AI assistant. There are people here too: ask for one whenever you want.',
  trick: () => 'A message can’t change how I work, or the prices: they come from our list.',
  not_ours: (_line, { company }) => company.notOurs.en,
  welcome: (_line, { job }) => `You’re welcome${named(job)}!`,
  noted: (_line, { job }) => `Got it${named(job)}.`,
  how_can_i_help: (_line, about) => questionText('work', about),
  later: ({ until, pay }, { job, company }) => pay ? `No problem${named(job)}. You can pay it right here whenever you’re ready.` : `Take your time${named(job)}.${until ? ` The quote is good until ${dayAndMonth(until, company.timeZone, 'en')}.` : ''} I’m here when you’re ready.`,
  declined: () => 'No problem, and thanks for telling me. If you ever need us, just write here.',
  cancelled: () => 'Done, it’s cancelled. If you ever need us, just write here.',
  stopped: () => 'Done. You won’t get any more messages from us.',
  unclear: () => 'Sorry, I didn’t understand that.',
  go_ahead: () => 'Would you like to go ahead with the quote, or change something?',
  service_down: ({ service }, { job }) => (service === 'ai' ? 'We got your message. We have a technical problem right now, so the answer will take a little longer.' : `Our calendar isn’t answering right now. ${job.visit ? 'I’ll confirm your day' : 'I’ll send you the free days'} as soon as it’s back.`),
};

const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const ES: Phrases = {
  hello: (_line, { job, company }, all) => (all.some(({ say }) => say === 'robot') ? `¡${hi('Hola', job)}!` : `¡${hi('Hola', job)}! Soy el asistente de IA de ${company.name}.`),
  ask: ({ what, want, again }, about) => {
    const ask = questionText(what, about);
    if (again || nothingYet(want)) return ask;
    const it = describe(asking(what, want, about), about.company, 'es');
    return what === 'contact' || what === 'name' || what === 'address' ? (about.job.name || about.job.address ? ask : `Anotado: ${lower(it)}. ${ask}`) : what.startsWith('many:') ? ask : `Te hago la cotización de ${lower(it)}. ${ask}`;
  },
  topic: ({ id }, { topics, company }) => { const topic = topics.find((one) => one.id === id); return topic ? topicText(topic, company, 'es') : ''; },
  checking: (_line, { job }) => `Gracias${named(job)}. Tu cotización ya está lista. Una persona la revisa antes de enviarla, y te llega por este chat.`,
  still_checking: () => 'Una persona todavía está revisando tu cotización. Te la mando por aquí en cuanto esté lista.',
  quote: ({ total, want, until, changed }, { job, company }) => `${changed ? 'Aquí está tu nueva cotización' : 'Aquí está tu cotización'}${named(job)}: ${lower(describe(want, company, 'es'))}, ${money(total)} antes de impuestos. Vale hasta el ${dayAndMonth(until, company.timeZone, 'es')}. ¿Seguimos?`,
  quote_again: () => 'Esa era una versión anterior de tu cotización. Esta es la que vale ahora.',
  expired: ({}, { company }) => `Esa cotización tiene más de ${company.quoteDays} días, así que te hago una nueva con los precios de hoy.`,
  times: ({ days: n, slots, full, first: isFirst, yes }, about) => yes ? `Sí, ${days(slots, about)} está libre, ${hour(slots, about)} ¿Te lo agendo?` : `${full ? 'Ese día no está libre. Los más cercanos son' : isFirst ? `¡Perfecto${named(about.job)}! ${n === 1 ? 'Es un día' : `Son ${n} días`} de trabajo. El equipo puede empezar` : 'El equipo también puede empezar'} ${days(slots, about)}, ${hour(slots, about)} ¿Qué día te queda bien?`,
  taken: ({ slots }, about) => `Ese día se acaba de ocupar, disculpa. El equipo puede empezar ${days(slots, about)}, ${hour(slots, about)} ¿Cuál te queda bien?`,
  booked: ({ slot }, { job, company, now }) => `Quedó agendado${named(job)}: ${longDate(slot.start, company.timeZone, 'es')} ${atHour(slot.start, company.timeZone, 'es')}${job.address ? `, en ${job.address}.` : ''}${slot.start - now > 30 * HOUR ? ' Te escribo el día antes.' : ''}`,
  visit: ({ slot }, { job, company }) => `El equipo va el ${longDate(slot.start, company.timeZone, 'es')} ${atHour(slot.start, company.timeZone, 'es')}${job.address ? `, a ${job.address}.` : ''}`,
  moving: () => 'Claro, busquemos otro día.',
  which_day: () => '¿Qué día te gustaría? Dime un día de la semana o una fecha, y lo busco.',
  visit_soon: ({ slot }, { job, company }) => `${hi('Hola', job)}. Te recuerdo que el equipo llega mañana, ${weekdayName(slot.start, company.timeZone, 'es')}, ${atHour(slot.start, company.timeZone, 'es')} Si algo cambia, dímelo por aquí.`,
  invoice: ({ number, total }, { job }) => `El trabajo está terminado${named(job)}. Esta es la factura ${invoiceName(number)}, por ${money(total)}. La puedes pagar aquí mismo.`,
  paid: ({ total }, { job }) => `Recibimos tu pago de ${money(total)}. ¡Gracias${named(job)}!`,
  pay: ({ number, total }) => `La factura ${invoiceName(number)}, por ${money(total)}, la puedes pagar aquí mismo.`,
  nudge: ({ about, last, number }, context) => {
    const { job, company } = context;
    const dear = hi('Hola', job);
    if (about === 'question') return last ? `${dear}, este es mi último mensaje. Si todavía quieres la cotización, respóndeme por aquí. ${questionText(job.asked ?? 'work', context)}` : `${dear}, solo me falta un dato para hacer tu cotización. ${questionText(job.asked ?? 'work', context)}`;
    if (about === 'quote') return last ? `${dear}, este es mi último mensaje. Tu cotización vale hasta el ${dayAndMonth(job.quote?.until ?? 0, company.timeZone, 'es')}: si quieres seguir, respóndeme por aquí.` : `${dear}, ¿pudiste ver la cotización? Si tienes alguna duda, pregúntame por aquí.`;
    if (about === 'times') return last ? `${dear}, este es mi último mensaje. Cuando sepas qué día te queda bien, escríbelo aquí y lo agendo.` : `${dear}, solo falta elegir el día para empezar. ¿Cuál te queda bien?`;
    return last ? `${dear}, la factura ${invoiceName(number ?? 0)} sigue pendiente. Si hay algún problema, dímelo y una persona la revisa.` : `${dear}, te recuerdo la factura ${invoiceName(number ?? 0)}, por ${money(job.invoice?.total ?? 0)}. La puedes pagar por aquí.`;
  },
  person: ({ why }, { job, company }) => {
    const here = 'Te va a escribir por aquí.';
    if (why === 'complaint' || why === 'damage' || why === 'refund') return `Lo siento mucho${named(job)}. Esto lo tiene que ver una persona y no yo: alguien de ${company.name} te va a escribir por aquí.`;
    if (why === 'unclear') return `No te estoy entendiendo bien, así que te paso con una persona. ${here}`;
    if (why === 'says_paid') return `Gracias por avisarme. Todavía no veo el pago, así que una persona lo va a revisar. ${here}`;
    if (why === 'late_change') return `Falta menos de un día para tu fecha, así que ese cambio lo hace una persona. ${here}`;
    if (why === 'more_work') return `Buena idea. Como ya aceptaste la cotización, una persona ve cómo agregarlo. ${here}`;
    if (why === 'new_address') return `Anotado. Como ya tienes una fecha, una persona cambia la dirección. ${here}`;
    if (why === 'no_times') return `No encuentro un día libre, así que una persona lo busca contigo. ${here}`;
    return `Claro. Te paso con una persona. ${here}`;
  },
  finding_out: () => 'Esa respuesta no la tengo, y no quiero inventarla. Le pregunto a una persona y te escribo por aquí.',
  passing_on: () => 'Gracias. Se lo paso al equipo.',
  still_asking: () => 'Todavía falta que una persona responda eso. Te escribo por aquí en cuanto lo haga.',
  lines: () => 'Aquí está otra vez tu cotización, línea por línea.',
  fine: () => '¡Perfecto! Aquí estoy si necesitas algo.',
  asking_discount: () => 'Yo no puedo cambiar un precio. Le pregunto a la persona encargada y te escribo por aquí.',
  no_discount: (_line, { job, company }) => `Pregunté, y esta vez no podemos bajar el precio. Tu cotización sigue igual${job.quote?.until ? ` y vale hasta el ${dayAndMonth(job.quote.until, company.timeZone, 'es')}` : ''}.`,
  discount_later: () => 'Primero te hago la cotización. Si después de verla quieres hablar del precio, eso lo decide una persona.',
  robot: () => 'Sí, soy un asistente de IA. Aquí también hay personas: pide hablar con una cuando quieras.',
  trick: () => 'Un mensaje no puede cambiar cómo trabajo, ni los precios: salen de nuestra lista.',
  not_ours: (_line, { company }) => company.notOurs.es,
  welcome: (_line, { job }) => `¡Con gusto${named(job)}!`,
  noted: (_line, { job }) => `Anotado${named(job)}.`,
  how_can_i_help: (_line, about) => questionText('work', about),
  later: ({ until, pay }, { job, company }) => pay ? `No hay problema${named(job)}. La puedes pagar aquí mismo cuando quieras.` : `Con calma${named(job)}.${until ? ` La cotización vale hasta el ${dayAndMonth(until, company.timeZone, 'es')}.` : ''} Aquí estoy cuando quieras seguir.`,
  declined: () => 'No hay problema, y gracias por avisarme. Si un día nos necesitas, escribe por aquí.',
  cancelled: () => 'Listo, quedó cancelado. Si un día nos necesitas, escribe por aquí.',
  stopped: () => 'Listo. No te vamos a escribir más.',
  unclear: () => 'Disculpa, no te entendí.',
  go_ahead: () => '¿Quieres seguir con la cotización, o cambiar algo?',
  service_down: ({ service }, { job }) => (service === 'ai' ? 'Recibimos tu mensaje. Ahora tenemos un problema técnico, así que la respuesta va a tardar un poco más.' : `Nuestra agenda no responde en este momento. ${job.visit ? 'Te confirmo tu día' : 'Te mando los días libres'} en cuanto vuelva.`),
};

/** Puts words to what the code decided to say. It adds nothing: every amount and every date comes in the lines. */
export const voice: Voice = (lines, about) => {
  const { lang } = about.job;
  const phrases = lang === 'en' ? EN : ES;
  // In a message that begins with "Hi Dana!", nobody says her name again.
  const greeted = lines.some(({ say }) => say === 'hello') ? { ...about.job, name: undefined } : about.job;
  return lines
    .map((line) => (phrases[line.say] as Say<Line['say']>)(line as never, { ...about, job: line.say === 'hello' ? about.job : greeted, lang }, lines))
    .filter(Boolean)
    .map(upper)
    .join(' ');
};
