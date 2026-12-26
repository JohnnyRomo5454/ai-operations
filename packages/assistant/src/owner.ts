import { describe, money, type AgentId, type Decision, type Job, type Lang, type PersonWhy, type ServiceId, type State, type Who } from '@operations/engine';

/** What is said to the owner: in the screens, and in the alerts of their phone. */

const pick = (lang: Lang) => (en: string, es: string): string => (lang === 'en' ? en : es);

export const agentName = (agent: AgentId, lang: Lang): string => ({ desk: pick(lang)('Front desk', 'Recepción'), sales: pick(lang)('Sales', 'Ventas'), scheduling: pick(lang)('Scheduling', 'Agenda'), billing: pick(lang)('Billing', 'Cobros') })[agent];
export const whoName = (who: Who, lang: Lang, job?: Job): string =>
  who === 'owner' ? pick(lang)('You', 'Tú') : who === 'customer' ? (job ? customerName(job, lang) : pick(lang)('Customer', 'Cliente')) : who === 'system' ? pick(lang)('System', 'Sistema') : agentName(who, lang);
export const serviceName = (service: ServiceId, lang: Lang): string => ({ ai: pick(lang)('AI model', 'Modelo de IA'), messages: pick(lang)('Text messages', 'Mensajes de texto'), calendar: pick(lang)('Calendar', 'Agenda'), payments: pick(lang)('Invoices and payments', 'Facturas y pagos'), alerts: pick(lang)('Alerts to your phone', 'Avisos a tu teléfono') })[service];

export const customerName = (job: Job, lang: Lang): string => job.name ?? `${pick(lang)('New customer', 'Cliente nuevo')} ${job.phone.slice(-4)}`;

/** A round amount, without its cents: for the limits, that are written so. */
export const round = (cents: number): string => money(cents).replace(/\.00$/, '');

export function whatIsIt(job: Job, state: State, lang: Lang): string {
  if (job.want.items.length === 0 && job.want.other.length === 0) return job.want.vague ? pick(lang)('A whole place, no details yet', 'Un lugar completo, todavía sin detalles') : pick(lang)('Hasn’t said what yet', 'Todavía no dice qué');
  const text = describe(job.want, state.company, lang);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ---------- what needs a decision ---------- */

export const PERSON: Record<PersonWhy, [string, string, string, string]> = {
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
  twice: ['paid twice', 'pagó dos veces', 'That invoice was already paid.', 'Esa factura ya estaba pagada.'],
  refused: ['could not be reached', 'no se pudo contactar', 'The service said it can’t be done, so it isn’t tried again.', 'El servicio respondió que no se puede, así que no se vuelve a intentar.'],
  more_work: ['wants to add work', 'quiere agregar trabajo', 'The quote was already accepted, and an accepted quote never changes.', 'La cotización ya está aceptada, y una cotización aceptada no cambia.'],
  new_address: ['gave another address', 'dio otra dirección', 'The calendar still has the first one, and agents don’t change it there.', 'La agenda todavía tiene la primera, y los agentes no la cambian ahí.'],
  opted_out: ['asked for no more messages', 'pidió no recibir más mensajes', 'There is work under way, and agents don’t write to them any more.', 'Hay un trabajo en marcha, y los agentes ya no le escriben.'],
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
    case 'note': return { title: l(`${who} left a note for the crew`, `${who} dejó un aviso para el equipo`), why: l('Agents can’t do anything with it, so it’s for you.', 'Los agentes no pueden hacer nada con esto, así que es para ti.') };
    case 'person': {
      const [en, es, whyEn, whyEs] = PERSON[decision.why ?? 'asked'];
      const { amount } = decision;
      if (decision.why === 'amount' && amount !== undefined && job.invoice) return { title: l(`${who} paid ${money(amount)}`, `${who} pagó ${money(amount)}`), why: l(`The invoice is for ${money(job.invoice.total)}.`, `La factura es de ${money(job.invoice.total)}.`) };
      if (decision.why === 'twice' && amount !== undefined) return { title: l(`${who} ${en}`, `${who} ${es}`), why: l(`Another ${money(amount)} arrived for an invoice that was already paid.`, `Llegaron otros ${money(amount)} por una factura que ya estaba pagada.`) };
      return { title: l(`${who} ${en}`, `${who} ${es}`), why: l(whyEn, whyEs) };
    }
    case 'done': return { title: l('Is the work done?', '¿El trabajo está terminado?'), why: l('Billing never sends an invoice until you say so.', 'Cobros nunca envía una factura hasta que tú lo digas.') };
  }
}

/** What it is waiting for from the owner, beside "You". */
export function neededText(decision: Decision, lang: Lang): string {
  const l = pick(lang);
  return { quote: l('Your approval', 'Tu aprobación'), price: l('A price', 'Un precio'), discount: l('A discount', 'Un descuento'), answer: l('An answer', 'Una respuesta'), note: l('To read', 'Para leer'), person: l('A person', 'Una persona'), done: l('Is it done?', '¿Terminó?') }[decision.kind];
}

/** In a list, in a few words. */
export function decisionShort(decision: Decision, job: Job, lang: Lang): string {
  const l = pick(lang);
  switch (decision.kind) {
    case 'quote': return l(`Quote of ${money(job.quote?.total ?? 0)}`, `Cotización de ${money(job.quote?.total ?? 0)}`);
    case 'price': return l('Missing price', 'Falta un precio');
    case 'discount': return l('A discount', 'Un descuento');
    case 'answer': return l('A question', 'Una pregunta');
    case 'note': return l('A note for the crew', 'Un aviso para el equipo');
    case 'person': return l('Needs a person', 'Necesita una persona');
    case 'done': return l('Is it done?', '¿Terminó?');
  }
}
