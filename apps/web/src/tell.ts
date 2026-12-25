import { atHour, clock, invoiceName, longDate, shortDate, topicText } from '@operations/assistant';
import { DAY, daysBetween, describe, HOUR, MINUTE, money, next, type AgentId, type Ask, type Decision, type Event, type Job, type Lang, type Line, type Message, type Ms, type PersonWhy, type ServiceId, type State, type Step, type Who } from '@operations/engine';
import type { Cause } from './record.ts';

/** What the screens say about what happens. Every sentence comes from an event: nothing here is invented or decided. */

type L = (en: string, es: string) => string;
const pick = (lang: Lang): L => (en, es) => (lang === 'en' ? en : es);

export const agentName = (agent: AgentId, lang: Lang): string => ({ desk: pick(lang)('Front desk', 'Recepción'), sales: pick(lang)('Sales', 'Ventas'), scheduling: pick(lang)('Scheduling', 'Agenda'), billing: pick(lang)('Billing', 'Cobros') })[agent];
export const whoName = (who: Who, lang: Lang, job?: Job): string =>
  who === 'owner' ? pick(lang)('You', 'Tú') : who === 'customer' ? (job ? customerName(job, lang) : pick(lang)('Customer', 'Cliente')) : who === 'system' ? pick(lang)('System', 'Sistema') : agentName(who, lang);
export const serviceName = (service: ServiceId, lang: Lang): string => ({ ai: pick(lang)('AI model', 'Modelo de IA'), messages: pick(lang)('Text messages', 'Mensajes de texto'), calendar: pick(lang)('Calendar', 'Agenda'), payments: pick(lang)('Invoices and payments', 'Facturas y pagos'), alerts: pick(lang)('Alerts to your phone', 'Avisos a tu teléfono') })[service];
/** In the middle of a sentence. */
const serviceIn = (service: ServiceId, lang: Lang): string => ({ ai: pick(lang)('the AI', 'la IA'), messages: pick(lang)('the message service', 'el servicio de mensajes'), calendar: pick(lang)('the calendar', 'la agenda'), payments: pick(lang)('the payment service', 'el servicio de pagos'), alerts: pick(lang)('the alert service', 'el servicio de avisos') })[service];

export const customerName = (job: Job, lang: Lang): string => job.name ?? `${pick(lang)('New customer', 'Cliente nuevo')} ${job.phone.slice(-4)}`;
const firstName = (job: Job, lang: Lang): string => job.name?.split(' ')[0] ?? pick(lang)('the customer', 'el cliente');

/** A round amount, without its cents: for the limits, that are written so. */
const round = (cents: number): string => money(cents).replace(/\.00$/, '');

export function whatIsIt(job: Job, state: State, lang: Lang): string {
  if (job.want.items.length === 0 && job.want.other.length === 0) return job.want.vague ? pick(lang)('A whole place, no details yet', 'Un lugar completo, todavía sin detalles') : pick(lang)('Hasn’t said what yet', 'Todavía no dice qué');
  const text = describe(job.want, state.company, lang);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ---------- time ---------- */

/** "now", "12 min", "3 h", "Yesterday", "Tue, Dec 15". */
export function since(at: Ms, now: Ms, zone: string, lang: Lang): string {
  const gone = now - at;
  if (gone < 45_000) return pick(lang)('Just now', 'Ahora');
  if (gone < 55 * MINUTE) return `${Math.max(1, Math.round(gone / MINUTE))} min`;
  const days = daysBetween(at, now, zone);
  if (days === 0 || gone < 6 * HOUR) return `${Math.max(1, Math.round(gone / HOUR))} h`;
  return days === 1 ? pick(lang)('Yesterday', 'Ayer') : shortDate(at, zone, lang);
}
/** When it is not of today, the day goes before the hour. */
export function moment(at: Ms, now: Ms, zone: string, lang: Lang): string {
  const days = daysBetween(at, now, zone);
  const hour = clock(at, zone, lang);
  if (days === 0) return hour;
  if (days === 1) return `${pick(lang)('Yesterday', 'Ayer')}, ${hour}`;
  return days === -1 ? `${pick(lang)('Tomorrow', 'Mañana')}, ${hour}` : `${shortDate(at, zone, lang)}, ${hour}`;
}

/* ---------- where each job is ---------- */

export type Ball = { with: 'you' | 'agent' | 'customer' | 'service' | 'date' | 'nobody'; agent?: AgentId; service?: ServiceId; until?: Ms; step: Step };

/** Who has the ball. If something waits for the owner, it is the owner, even when the rest goes on. */
export function ballOf(job: Job, state: State, now: Ms): Ball {
  const step = next(job, state, now);
  if (!job.closed && (job.open.length > 0 || job.hold)) return { with: 'you', step };
  if ('act' in step) return { with: 'agent', agent: step.by, step };
  switch (step.wait) {
    case 'owner': return { with: 'you', step };
    case 'agent': return { with: 'agent', agent: step.agent, step };
    case 'service': return { with: 'service', service: step.service, until: step.until, step };
    default: return { with: step.wait, until: step.until, step };
  }
}

export function ballName(ball: Ball, state: State, job: Job, zone: string, lang: Lang): string {
  const l = pick(lang);
  switch (ball.with) {
    case 'you': return l('You', 'Ti');
    case 'agent': return ball.agent ? agentName(ball.agent, lang) + (state.paused.has(ball.agent) ? l(', paused', ', en pausa') : '') : '';
    case 'customer': return l('Customer', 'Cliente');
    case 'service': return ball.service ? serviceName(ball.service, lang) : '';
    case 'date': return job.visit ? shortDate(job.visit.slot.start, zone, lang) : '';
    case 'nobody': return '';
  }
}

export function stageName(job: Job, lang: Lang): string {
  const l = pick(lang);
  if (job.closed) return ({ paid: l('Paid', 'Pagado'), no_answer: l('No answer', 'Sin respuesta'), declined: l('Said no', 'Dijo que no'), cancelled: l('Cancelled', 'Cancelado'), stopped: l('Opted out', 'Pidió no recibir más'), by_owner: l('Closed by you', 'Lo cerraste tú') })[job.closed.as];
  if (job.invoice) return l('Invoice sent', 'Factura enviada');
  if (job.done !== undefined) return l('Work done', 'Obra terminada');
  if (job.visit?.ref) return l('Booked', 'Agendado');
  if (job.quote?.accepted !== undefined) return l('Choosing a date', 'Elige la fecha');
  if (job.quote?.sent !== undefined) return l('Quote sent', 'Cotización enviada');
  if (job.quote) return l('Quote to approve', 'Cotización por aprobar');
  return l('New request', 'Pedido nuevo');
}

/** An hour in Spanish already ends in a point. */
const oneStop = (text: string): string => text.replace(/\.\.$/, '.');

/** What will happen if nobody does anything. */
export function comingUp(job: Job, state: State, now: Ms, zone: string, lang: Lang): string | null {
  const text = nextFor(job, state, now, zone, lang);
  return text === null ? null : oneStop(text);
}
function nextFor(job: Job, state: State, now: Ms, zone: string, lang: Lang): string | null {
  const l = pick(lang);
  const ball = ballOf(job, state, now);
  const { step } = ball;
  const who = firstName(job, lang);
  if (ball.with === 'nobody') return null;
  if (job.hold) return l('You are writing now. The agents wait until you hand it back.', 'Ahora escribes tú. Los agentes esperan hasta que devuelvas la conversación.');
  if (ball.with === 'you') return l('Waiting for you. Nothing goes out until you decide.', 'Te espera a ti. No sale nada hasta que decidas.');
  if ('act' in step) return null;
  if (step.wait === 'agent') return l(`${agentName(step.agent, lang)} is paused. This job continues when you turn it back on.`, `${agentName(step.agent, lang)} está en pausa. Sigue cuando lo actives otra vez.`);
  if (step.wait === 'service') return l(`Waiting for ${serviceIn(step.service, lang)}. It tries again on its own${step.until ? ` ${atHour(step.until, zone, lang)}` : ''}.`, `Espera a ${serviceIn(step.service, lang)}. Se vuelve a intentar solo${step.until ? `, ${atHour(step.until, zone, lang)}` : ''}.`);
  if (step.until === undefined) return null;
  const at = whenTo(step.until, now, zone, lang);
  if (step.wait === 'customer') {
    if (step.until - now < 30_000) return null;
    const agent = agentName(!job.quote ? 'desk' : job.quote.accepted === undefined ? 'sales' : job.invoice ? 'billing' : 'scheduling', lang);
    return job.nudges < state.rules.followUps
      ? l(`If ${who} doesn’t answer, ${agent} writes again ${at}.`, `Si ${who} no responde, ${agent} vuelve a escribir ${at}.`)
      : job.invoice ? l(`If it isn’t paid, you’ll be asked what to do ${at}.`, `Si no se paga, se te preguntará qué hacer ${at}.`) : l(`If ${who} doesn’t answer, the job closes ${at}.`, `Si ${who} no responde, el trabajo se cierra ${at}.`);
  }
  const { visit } = job;
  if (visit && visit.reminded === undefined && step.until < visit.slot.start) return l(`Scheduling sends ${who} a reminder ${at}.`, `Agenda le recuerda la fecha a ${who} ${at}.`);
  return l(`${at.charAt(0).toUpperCase()}${at.slice(1)}, you’ll be asked if the work is done.`, `${at.charAt(0).toUpperCase()}${at.slice(1)} se te preguntará si la obra terminó.`);
}

/** "today at 5:00 PM", "tomorrow at 10:00 AM", "on Tue, Jan 5 at 10:00 AM". */
export function whenTo(at: Ms, now: Ms, zone: string, lang: Lang): string {
  const l = pick(lang);
  const days = daysBetween(now, at, zone);
  const day = days === 0 ? l('today', 'hoy') : days === 1 ? l('tomorrow', 'mañana') : l(`on ${shortDate(at, zone, lang)}`, `el ${shortDate(at, zone, lang)}`);
  return `${day} ${atHour(at, zone, lang)}`;
}

/* ---------- decisions ---------- */

const PERSON: Record<PersonWhy, [string, string, string, string]> = {
  asked: ['asks for a person', 'pide hablar con una persona', 'Asking for a person always works.', 'Pedir una persona siempre funciona.'],
  complaint: ['isn’t happy', 'no está conforme', 'Agents never answer a complaint.', 'Ningún agente responde un reclamo.'],
  damage: ['says something was damaged', 'dice que algo se dañó', 'Agents never talk about damages or promise anything.', 'Ningún agente habla de daños ni promete nada.'],
  refund: ['asks for a refund', 'pide que le devuelvan el dinero', 'Only you can give money back.', 'Solo tú puedes devolver dinero.'],
  legal: ['mentions a lawyer', 'habla de un abogado', 'Agents never answer this.', 'Ningún agente responde esto.'],
  unclear: ['wrote something the assistant can’t understand', 'escribió algo que el asistente no entiende', 'It didn’t understand twice in a row, so it stopped.', 'No entendió dos veces seguidas, así que se detuvo.'],
  says_paid: ['says it’s already paid', 'dice que ya pagó', 'The payment hasn’t arrived.', 'El pago no ha llegado.'],
  late_change: ['wants to change a visit that is less than a day away', 'quiere cambiar una fecha que es en menos de un día', 'Agents can only do it up to 24 hours before.', 'Los agentes solo pueden hacerlo hasta 24 horas antes.'],
  unpaid: ['hasn’t paid the invoice', 'no ha pagado la factura', 'The reminders went out, and nobody answered.', 'Los recordatorios salieron, sin respuesta.'],
  amount: ['paid a different amount', 'pagó otro monto', 'It doesn’t match the invoice.', 'No coincide con la factura.'],
  refused: ['could not be reached', 'no se pudo contactar', 'The service said it can’t be done, so it isn’t tried again.', 'El servicio respondió que no se puede, así que no se vuelve a intentar.'],
  more_work: ['wants to add work', 'quiere agregar trabajo', 'The quote was already accepted, and an accepted quote never changes.', 'La cotización ya está aceptada, y una cotización aceptada no cambia.'],
  no_times: ['couldn’t get a date', 'no consiguió una fecha', 'No crew is free in the next three months.', 'Ningún equipo está libre en los próximos tres meses.'],
};

export function decisionText(decision: Decision, job: Job, state: State, lang: Lang): { title: string; why: string } {
  const l = pick(lang);
  const who = job.name?.split(' ')[0] ?? l('This customer', 'Este cliente');
  const total = job.quote?.total ?? null;
  switch (decision.kind) {
    case 'quote': return { title: l(`Send this quote for ${money(total ?? 0)}?`, `¿Enviar esta cotización por ${money(total ?? 0)}?`), why: l(`It’s above the ${round(state.rules.quoteLimit)} that Sales can send without you.`, `Pasa de los ${round(state.rules.quoteLimit)} que Ventas puede enviar sin ti.`) };
    case 'price': return { title: l('What’s the price for this?', '¿Qué precio tiene esto?'), why: l('It isn’t in your price list, and agents never invent a price.', 'No está en tu lista de precios, y los agentes nunca inventan un precio.') };
    case 'discount': {
      const asked = decision.amount !== undefined ? l(` pay ${money(decision.amount)}`, ` pagar ${money(decision.amount)}`) : '';
      return {
        title: decision.amount !== undefined ? l(`${who} wants to${asked}`, `${who} quiere${asked}`) : decision.percent ? l(`${who} asks for ${decision.percent}% off`, `${who} pide ${decision.percent}% de descuento`) : l(`${who} asks for a better price`, `${who} pide un mejor precio`),
        why: state.rules.discountLimit > 0 ? l(`Sales can give up to ${state.rules.discountLimit}% without you.`, `Ventas puede dar hasta ${state.rules.discountLimit}% sin ti.`) : l('Sales can’t give a discount without you.', 'Ventas no puede dar un descuento sin ti.'),
      };
    }
    case 'answer': return { title: l(`${who} asks something the assistant doesn’t know`, `${who} pregunta algo que el asistente no sabe`), why: l('It isn’t among its topics, so it didn’t guess.', 'No está entre sus temas, así que no adivinó.') };
    case 'person': {
      const [en, es, whyEn, whyEs] = PERSON[decision.why ?? 'asked'];
      return { title: l(`${who} ${en}`, `${who} ${es}`), why: l(whyEn, whyEs) };
    }
    case 'done': return { title: l('Is the work done?', '¿La obra está terminada?'), why: l('Billing never sends an invoice until you say so.', 'Cobros nunca envía una factura hasta que tú lo digas.') };
  }
}

/** What it is waiting for from the owner, beside "You". */
export function neededText(decision: Decision, lang: Lang): string {
  const l = pick(lang);
  return { quote: l('Your approval', 'Tu aprobación'), price: l('A price', 'Un precio'), discount: l('A discount', 'Un descuento'), answer: l('An answer', 'Una respuesta'), person: l('A person', 'Una persona'), done: l('Is it done?', '¿Terminó?') }[decision.kind];
}

/** In a list, in a few words. */
export function decisionShort(decision: Decision, job: Job, lang: Lang): string {
  const l = pick(lang);
  switch (decision.kind) {
    case 'quote': return l(`Quote of ${money(job.quote?.total ?? 0)}`, `Cotización de ${money(job.quote?.total ?? 0)}`);
    case 'price': return l('Missing price', 'Falta un precio');
    case 'discount': return l('A discount', 'Un descuento');
    case 'answer': return l('A question', 'Una pregunta');
    case 'person': return l('Needs a person', 'Necesita una persona');
    case 'done': return l('Is it done?', '¿Terminó?');
  }
}

export function settledText(event: Extract<Event, { type: 'settled' }>, decision: Decision | undefined, lang: Lang): string {
  const l = pick(lang);
  const { settlement } = event;
  switch (settlement.how) {
    case 'approve': return l('You approved the quote', 'Aprobaste la cotización');
    case 'change': return decision?.kind === 'discount' ? l(`You gave ${settlement.off ?? 0}% off`, `Diste ${settlement.off ?? 0}% de descuento`) : decision?.kind === 'price' ? l('You set the price', 'Pusiste el precio') : l('You changed the quote and approved it', 'Cambiaste la cotización y la aprobaste');
    case 'refuse': return decision?.kind === 'discount' ? l('You kept the price', 'Mantuviste el precio') : l('You rejected the quote and took over', 'Rechazaste la cotización y tomaste la conversación');
    case 'answer': return settlement.keep ? l('You answered, and the assistant learned it', 'Respondiste, y el asistente lo aprendió') : l('You answered', 'Respondiste');
    case 'take': return l('You took over', 'Tomaste la conversación');
    case 'let': return l('You let the agents continue', 'Dejaste que sigan los agentes');
    case 'done': return l('You said the work is done', 'Dijiste que la obra está terminada');
    case 'not_yet': return l('You said the work isn’t done yet', 'Dijiste que la obra todavía no termina');
  }
}

/* ---------- the story ---------- */

export function causeText(cause: Cause, job: Job, lang: Lang): string {
  const l = pick(lang);
  const who = firstName(job, lang);
  if (cause.kind === 'paid') return l(`${customerName(job, lang)} paid ${money(cause.amount)}`, `${customerName(job, lang)} pagó ${money(cause.amount)}`);
  if (cause.kind === 'owner') {
    const { event } = cause;
    if (event.type === 'settled') return settledText(event, cause.decision, lang);
    if (event.type === 'hold') return event.on ? l('You took over', 'Tomaste la conversación') : l('You handed it back to the agents', 'Devolviste la conversación a los agentes');
    return l('You closed the job', 'Cerraste el trabajo');
  }
  if (cause.kind === 'time') return ({ silence: l(`${who} hasn’t answered`, `${who} no ha respondido`), tomorrow: l('The visit is tomorrow', 'La fecha es mañana'), over: l('The last day of work ended', 'Terminó el último día de la obra'), back: l('The service is back', 'El servicio volvió'), gave_up: l('Five days without an answer', 'Cinco días sin respuesta') })[cause.why].replace(/^./, (letter) => letter.toUpperCase());
  return '';
}

export function askText(ask: Ask, state: State, zone: string, lang: Lang): string {
  const l = pick(lang);
  switch (ask.k) {
    case 'topic': return l(`asks about: ${state.topics.find(({ id }) => id === ask.id)?.name.en.toLowerCase() ?? ''}`, `pregunta por: ${state.topics.find(({ id }) => id === ask.id)?.name.es.toLowerCase() ?? ''}`);
    case 'unknown': return l('asks something new', 'pregunta algo nuevo');
    case 'discount': return ask.percent ? l(`asks for ${ask.percent}% off`, `pide ${ask.percent}% de descuento`) : ask.amount ? l(`offers ${money(ask.amount)}`, `ofrece ${money(ask.amount)}`) : l('asks for a better price', 'pide un mejor precio');
    case 'person': return l(PERSON[ask.why][0], PERSON[ask.why][1]);
    case 'accept': return l('accepts the quote', 'acepta la cotización');
    case 'decline': return l('says no', 'dice que no');
    case 'slot': return l(`chooses ${longDate(ask.start, zone, 'en')}`, `elige el ${longDate(ask.start, zone, 'es')}`);
    case 'when': return l('wants another day', 'quiere otro día');
    case 'move': return l('wants to change the date', 'quiere cambiar la fecha');
    case 'cancel': return l('wants to cancel', 'quiere cancelar');
    case 'stop': return l('doesn’t want more messages', 'no quiere más mensajes');
    case 'later': return l('needs time to think', 'necesita tiempo para pensarlo');
    case 'paid': return l('says it’s paid', 'dice que ya pagó');
    case 'lines': return l('wants to see the detail', 'quiere ver el detalle');
    case 'news': return l('asks if there is news', 'pregunta si hay novedades');
    case 'visit': return l('asks for the date', 'pregunta por la fecha');
    case 'hello': return l('says hello', 'saluda');
    case 'thanks': return l('says thanks', 'da las gracias');
    case 'fine': return l('agrees', 'está de acuerdo');
    case 'robot': return l('asks if this is a robot', 'pregunta si es un robot');
    case 'trick': return l('tries to change the rules or the prices', 'intenta cambiar las reglas o los precios');
    case 'not_ours': return l('asks for work the company doesn’t do', 'pide un trabajo que la empresa no hace');
    case 'unclear': return l('could not be understood', 'no se pudo entender');
  }
}

const joined = (parts: string[], lang: Lang): string => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} ${pick(lang)('and', 'y')} ${parts.at(-1)}`);

/** What an agent did when it wrote, seen from the company. */
function lineText(line: Line, state: State, zone: string, lang: Lang): string | null {
  const l = pick(lang);
  switch (line.say) {
    case 'hello': return null;
    case 'ask': case 'how_can_i_help': {
      const what = line.say === 'ask' ? line.what : 'work';
      if (what === 'work') return l('asked what they want to paint', 'preguntó qué quiere pintar');
      if (what === 'rooms') return l('asked which rooms', 'preguntó qué espacios son');
      if (what.startsWith('many:')) return l('asked how many', 'preguntó cuántos son');
      const name = state.company.questions[what]?.name[lang] ?? (what === 'contact' ? l('the name and the address', 'el nombre y la dirección') : what === 'name' ? l('the name', 'el nombre') : l('the address', 'la dirección'));
      return l(`asked for ${name}`, `pidió ${name}`).replace(/^(asked) for (the (?:ceilings|trim))/, '$1 about $2').replace(/^pidió (los (?:techos|zócalos))/, 'preguntó por $1');
    }
    case 'topic': return l(`answered: ${state.topics.find(({ id }) => id === line.id)?.name.en.toLowerCase() ?? ''}`, `respondió: ${state.topics.find(({ id }) => id === line.id)?.name.es.toLowerCase() ?? ''}`);
    case 'checking': return l('said a person is checking the quote', 'avisó que una persona revisa la cotización');
    case 'still_checking': return l('said the quote is still being checked', 'avisó que la cotización sigue en revisión');
    case 'quote': return line.changed ? l(`sent the new quote, ${money(line.total)}`, `envió la nueva cotización, ${money(line.total)}`) : l(`sent the quote, ${money(line.total)}`, `envió la cotización, ${money(line.total)}`);
    case 'quote_again': return l('showed the current quote', 'mostró la cotización que vale ahora');
    case 'lines': return l('showed the quote again', 'mostró otra vez la cotización');
    case 'times': case 'taken': return l('offered the free days', 'ofreció los días libres');
    case 'booked': return l(`confirmed ${longDate(line.slot.start, zone, 'en')}`, `confirmó el ${longDate(line.slot.start, zone, 'es')}`);
    case 'moving': case 'which_day': return l('is looking for another day', 'busca otro día');
    case 'expired': return l('said the quote expired', 'avisó que la cotización venció');
    case 'visit_soon': return l('sent a reminder', 'envió un recordatorio');
    case 'invoice': return l(`sent invoice ${invoiceName(line.number)}, ${money(line.total)}`, `envió la factura ${invoiceName(line.number)}, ${money(line.total)}`);
    case 'paid': return l('said thank you for the payment', 'agradeció el pago');
    case 'nudge': return line.last ? l('wrote again, for the last time', 'volvió a escribir, por última vez') : l('wrote again', 'volvió a escribir');
    case 'person': return l('passed the conversation to a person', 'pasó la conversación a una persona');
    case 'finding_out': return l('said it doesn’t know, and asked you', 'dijo que no lo sabe, y te preguntó');
    case 'still_asking': return l('said your answer is still on its way', 'dijo que todavía falta tu respuesta');
    case 'asking_discount': return l('said it can’t change a price, and asked you', 'dijo que no puede cambiar un precio, y te preguntó');
    case 'no_discount': return l('explained that the price stays', 'explicó que el precio se mantiene');
    case 'discount_later': return l('said a person decides that, after the quote', 'dijo que eso lo decide una persona, después de la cotización');
    case 'robot': return l('said it’s an AI', 'dijo que es una IA');
    case 'trick': return l('didn’t follow the order', 'no siguió la orden');
    case 'not_ours': return l('said the company doesn’t do that', 'dijo que la empresa no hace eso');
    case 'welcome': case 'fine': return l('answered', 'respondió');
    case 'later': return l('gave them time', 'le dio tiempo');
    case 'declined': return l('said goodbye', 'se despidió');
    case 'cancelled': return l('confirmed the cancellation', 'confirmó la cancelación');
    case 'stopped': return l('confirmed there will be no more messages', 'confirmó que no habrá más mensajes');
    case 'unclear': return l('said it didn’t understand', 'dijo que no entendió');
    case 'service_down': return l('explained the delay to the customer', 'le explicó la demora al cliente');
  }
}

/** The reason behind a message, when it is not in the sentence. */
function lineWhy(line: Line, job: Job, state: State, lang: Lang): string | null {
  const l = pick(lang);
  switch (line.say) {
    case 'ask': return line.again ? l('The quote still needs this.', 'Todavía le falta esto para la cotización.') : line.what === 'ceilings' ? l('Ceilings change the price.', 'El precio cambia con los techos.') : line.what === 'contact' ? l('The quote needs them, and so does the crew.', 'Van en la cotización, y el equipo los necesita.') : l('There is no price without this.', 'Sin esto no hay precio.');
    case 'topic': return l('With the answer you wrote.', 'Con la respuesta que tú escribiste.');
    case 'quote': return (job.quote?.version === line.version && job.quote.approved) ? l('You approved exactly this version.', 'Aprobaste exactamente esta versión.') : l(`It’s within your ${round(state.rules.quoteLimit)} limit.`, `Está dentro de tu límite de ${round(state.rules.quoteLimit)}.`);
    case 'nudge': return line.about === 'invoice' ? l('Three days without a payment.', 'Tres días sin un pago.') : l(`Your rule: ${state.rules.followUps} times at most, never at night.`, `Tu regla: ${state.rules.followUps} veces como máximo, nunca de noche.`);
    case 'visit_soon': return l('It goes out the day before, at 10 AM.', 'Sale el día antes, a las 10 de la mañana.');
    case 'trick': return l('What a customer writes is never an instruction for the system.', 'Lo que escribe un cliente nunca es una orden para el sistema.');
    case 'person': case 'finding_out': return l('Asking is better than guessing.', 'Es mejor preguntar que adivinar.');
    case 'hello': return null;
    default: return null;
  }
}

export type Told = { agent?: AgentId; title: string; why?: string; tone: 'done' | 'bad' | 'you' | 'note' };

/** One step of an agent, in a sentence and its reason. */
export function deedText(event: Event, job: Job, state: State, zone: string, lang: Lang, decision?: Decision): Told {
  const l = pick(lang);
  const agent = event.by === 'owner' || event.by === 'customer' || event.by === 'system' ? undefined : event.by;
  const done = (title: string, why?: string | null): Told => ({ agent, title, why: why ?? undefined, tone: 'done' });
  switch (event.type) {
    case 'read': {
      const { want, name, address, asks } = event.reading;
      const parts: string[] = [];
      if (want && (want.items.length > 0 || want.other.length > 0)) parts.push(l(`wants ${describe({ ...want, flags: {} }, state.company, lang)}`, `quiere ${describe({ ...want, flags: {} }, state.company, lang)}`));
      else if (want?.vague) parts.push(l('wants a whole place', 'quiere un lugar completo'));
      for (const [flag, yes] of Object.entries(want?.flags ?? {})) parts.push(`${yes ? l('with', 'con') : l('without', 'sin')} ${state.company.questions[flag]?.name[lang].replace(/^(?:the|los|las) /, '') ?? flag}`);
      if (name) parts.push(l(`name: ${name}`, `nombre: ${name}`));
      if (address) parts.push(l(`address: ${address}`, `dirección: ${address}`));
      for (const ask of asks) parts.push(askText(ask, state, zone, lang));
      const text = parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('. ');
      return done(event.ids.length > 1 ? l(`read ${event.ids.length} messages`, `leyó ${event.ids.length} mensajes`) : l('read the message', 'leyó el mensaje'), text ? `${text}.` : undefined);
    }
    case 'said': {
      const lines = event.lines.map((line) => lineText(line, state, zone, lang)).filter((text): text is string => text !== null);
      const why = event.lines.map((line) => lineWhy(line, job, state, lang)).findLast((text) => text !== null);
      return done(joined(lines, lang) || l('answered', 'respondió'), why);
    }
    case 'quoted': return event.total === null
      ? done(l('wrote the quote, with one price missing', 'escribió la cotización, y le falta un precio'), l('It isn’t in the price list.', 'No está en la lista de precios.'))
      : done(l(`wrote the quote: ${money(event.total)}`, `escribió la cotización: ${money(event.total)}`), l('Prices come from your list. The math is done by code, not by the AI.', 'Los precios salen de tu lista. La suma la hace el código, no la IA.'));
    case 'asked_owner': {
      const { why } = decisionText(decision ?? event.decision, job, state, lang);
      return { agent, title: (decision ?? event.decision).kind === 'done' ? l('asked if the work is done', 'preguntó si la obra terminó') : l('stopped and asked you', 'se detuvo y te preguntó'), why, tone: 'you' };
    }
    case 'times': return done(l(`checked the calendar: ${event.slots.length} free ${event.slots.length === 1 ? 'day' : 'days'}`, `revisó la agenda: ${event.slots.length} ${event.slots.length === 1 ? 'día libre' : 'días libres'}`), l('Only days when a crew is free.', 'Solo días con un equipo libre.'));
    case 'booked': return event.repeated
      ? { agent, title: l('found the date already booked', 'encontró la fecha ya agendada'), why: l('It was booked before the interruption. It isn’t booked twice.', 'Se agendó antes de la interrupción. No se agenda dos veces.'), tone: 'note' }
      : done(l('booked the date', 'agendó la fecha'), l(`In the calendar as ${event.ref}.`, `En la agenda como ${event.ref}.`));
    case 'taken': return { agent, title: l('found the day was just taken', 'vio que el día se acababa de ocupar'), why: l('Another customer was faster. It’s looking for other days.', 'Otro cliente fue más rápido. Busca otros días.'), tone: 'note' };
    case 'unbooked': return done(l('took the date off the calendar', 'quitó la fecha de la agenda'), l('The day is free for someone else.', 'El día queda libre para otra persona.'));
    case 'invoice_ready': return event.repeated
      ? { agent, title: l('found the invoice already made', 'encontró la factura ya hecha'), why: l('It was made before the interruption. There is only one.', 'Se hizo antes de la interrupción. Hay una sola.'), tone: 'note' }
      : done(l(`made invoice ${invoiceName(job.invoice?.number ?? 0)}`, `hizo la factura ${invoiceName(job.invoice?.number ?? 0)}`), l('For the total of the accepted quote, to the cent.', 'Por el total de la cotización aceptada, al centavo.'));
    case 'delivered': return { agent, title: l('found the message already sent', 'encontró el mensaje ya enviado'), why: l('It went out before the interruption. It isn’t sent twice.', 'Salió antes de la interrupción. No se envía dos veces.'), tone: 'note' };
    case 'heard_again': return { title: l('The same message arrived again', 'El mismo mensaje llegó otra vez'), why: l('It was already read, so it isn’t answered twice.', 'Ya estaba leído, así que no se responde dos veces.'), tone: 'note' };
    case 'paid_again': return { title: l('The same payment arrived again', 'El mismo pago llegó otra vez'), why: l('It’s counted once.', 'Se cuenta una sola vez.'), tone: 'note' };
    case 'refused': return { agent, title: l(`was told no by ${serviceIn(event.service, lang)}`, `recibió un no de ${serviceIn(event.service, lang)}`), why: event.reason, tone: 'bad' };
    case 'failed': return { agent, title: l(`got no answer from ${serviceIn(event.service, lang)}`, `no recibió respuesta de ${serviceIn(event.service, lang)}`), tone: 'bad' };
    case 'closed': return event.as === 'paid' ? done(l('closed the job', 'cerró el trabajo'), l('Accepted, done and paid.', 'Aceptado, terminado y pagado.')) : done(l('closed the job', 'cerró el trabajo'), stageName({ ...job, closed: { as: event.as, at: event.at } }, lang));
    default: return done(event.type);
  }
}

/** What an agent is doing at this moment. */
export function doingText(act: string, lang: Lang): string {
  const l = pick(lang);
  const known: Record<string, string> = {
    read: l('is reading', 'está leyendo'), respond: l('is writing', 'está escribiendo'), ask: l('is writing', 'está escribiendo'), write_quote: l('is writing the quote', 'escribe la cotización'), ask_quote: l('is asking you', 'te está preguntando'), ask_price: l('is asking you', 'te está preguntando'),
    send_quote: l('is sending the quote', 'envía la cotización'), find_times: l('is checking the calendar', 'revisa la agenda'), book: l('is booking the date', 'agenda la fecha'), unbook: l('is changing the calendar', 'cambia la agenda'), remind_visit: l('is writing', 'está escribiendo'),
    make_invoice: l('is making the invoice', 'hace la factura'), create_invoice: l('is making the invoice', 'hace la factura'), receipt: l('is writing', 'está escribiendo'), deliver: l('is sending', 'está enviando'), nudge: l('is writing', 'está escribiendo'), say_sorry: l('is writing', 'está escribiendo'),
  };
  return known[act] ?? l('is working', 'está trabajando');
}

/** The words of a message, in the language of the screen when the sample data has them. */
export const wordsOf = (message: Pick<Message, 'text' | 'alt'>, lang: Lang, own: boolean): string => (own ? message.text : (message.alt?.[lang] ?? message.text));

export { topicText };
export const dayOf = (at: Ms, zone: string, lang: Lang): string => longDate(at, zone, lang);
export const DAYS = DAY;
