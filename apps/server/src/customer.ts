import { atHour, invoiceName, longDate, topicText } from '@operations/assistant';
import { lineTotal, money, sum, type Job, type Lang, type State, type Tap } from '@operations/engine';

/*
 * The page of the customer. A text message has no buttons, so it takes a link to this page: the quote with its lines, the free
 * days, the visit or the invoice, whatever comes next. It is plain HTML with forms: it needs no JavaScript.
 */

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export const PAGE_STYLE = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#e8ecf5;color:#0e1330;font:400 1.0625rem/1.5 system-ui,sans-serif;-webkit-text-size-adjust:100%}main{max-width:32rem;margin:0 auto;padding:1.5rem 1rem 3rem}.sheet{background:#fff;border:1px solid #d8ddea;border-radius:.75rem;padding:1.25rem}h1{font-size:1.5rem;line-height:1.2;margin:0 0 .25rem}p{margin:.25rem 0 0;color:#545c79}table{width:100%;border-collapse:collapse;margin:1rem 0 0}th,td{padding:.5rem 0;border-top:1px solid #e8ebf3;text-align:left;font-weight:400;vertical-align:top}td{text-align:right;white-space:nowrap;padding-left:1rem}tfoot th,tfoot td{font-weight:600}form{margin:1rem 0 0}form+form{margin-top:.5rem}button{width:100%;min-height:3rem;border:1px solid #d8ddea;border-radius:.5rem;background:#fff;color:inherit;font:600 1.0625rem/1.25 system-ui,sans-serif;cursor:pointer}button.main{background:#0e1330;border-color:#0e1330;color:#fff}button:focus-visible{outline:2px solid #2440f0;outline-offset:2px}.done{color:#0b7447;font-weight:600}header{font-weight:600;padding:0 .25rem 1rem}footer{padding:1rem .25rem 0;font-size:.9375rem;color:#545c79}`;

const page = (lang: Lang, company: string, title: string, body: string): string => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)}. ${escape(company)}</title><link rel="stylesheet" href="/c.css"></head>
<body><main><header>${escape(company)}</header><div class="sheet">${body}</div></main></body></html>`;

const button = (tap: Tap, text: string, main = false): string => `<form method="post"><input type="hidden" name="k" value="${tap.k}"><input type="hidden" name="v" value="${tap.k === 'accept' ? tap.version : tap.start}"><button${main ? ' class="main"' : ''}>${escape(text)}</button></form>`;

/** What the customer sees now. What they can touch is only what the job allows at this moment. */
export function customerPage(job: Job, state: State): string {
  const { lang, quote, visit, invoice } = job;
  const { company } = state;
  const L = (en: string, es: string): string => (lang === 'en' ? en : es);
  const zone = company.timeZone;
  const day = (at: number): string => { const text = longDate(at, zone, lang); return text.charAt(0).toUpperCase() + text.slice(1); };
  const title = (text: string, below = ''): string => `<h1>${escape(text)}</h1>${below ? `<p>${escape(below)}</p>` : ''}`;
  const table = quote && quote.total !== null
    ? `<table><tbody>${quote.lines.map((line) => `<tr><th scope="row">${escape(line.name[lang])}${line.qty > 1 ? ` ×\u00a0${line.qty.toLocaleString('en-US')}` : ''}</th><td>${money(lineTotal(line) ?? 0)}</td></tr>`).join('')}${quote.off > 0 ? `<tr><th scope="row">${L(`${quote.off}% off`, `${quote.off}% de descuento`)}</th><td>−${money((sum(quote.lines) ?? 0) - quote.total)}</td></tr>` : ''}</tbody><tfoot><tr><th scope="row">${L('Total before tax', 'Total antes de impuestos')}</th><td>${money(quote.total)}</td></tr></tfoot></table>`
    : '';
  const show = (name: string, body: string): string => page(lang, company.name, name, body);

  // They may have asked something after the end: this page still says how it ended.
  if (job.paid !== undefined || job.aside === 'paid') return show(L('Paid', 'Pagado'), `${title(L('Paid. Thank you!', 'Pagado. ¡Gracias!'), invoice ? `${L('Invoice', 'Factura')} ${invoiceName(invoice.number)}, ${money(invoice.total)}` : '')}${table}`);
  if (job.closed || job.aside) return show(L('Closed', 'Cerrado'), title(L('This job is closed', 'Este trabajo está cerrado'), L('If you need us, write to us in the conversation.', 'Si nos necesitas, escríbenos en la conversación.')));
  if (invoice?.ref) {
    const how = state.topics.find(({ id }) => id === 'payment');
    return show(L('Invoice', 'Factura'), `${title(`${L('Invoice', 'Factura')} ${invoiceName(invoice.number)}`, how ? topicText(how, company, lang) : '')}${table}`);
  }
  if (visit?.ref) return show(L('Your date', 'Tu fecha'), `${title(day(visit.slot.start), `${atHour(visit.slot.start, zone, lang)}${job.address ? `. ${job.address}` : ''}`)}<p class="done">${L('Booked', 'Agendado')}</p>${table}`);
  if (quote?.accepted !== undefined && job.slots.length > 0 && !visit) return show(L('Choose a day', 'Elige el día'), `${title(L('Which day works for you?', '¿Qué día te queda bien?'), atHour(job.slots[0]?.start ?? 0, zone, lang))}${job.slots.map(({ start }) => button({ k: 'slot', start }, day(start))).join('')}`);
  if (quote?.sent !== undefined && quote.accepted === undefined && quote.total !== null) return show(L('Your quote', 'Tu cotización'), `${title(L('Your quote', 'Tu cotización'), `${job.name ?? ''}${job.address ? `. ${job.address}` : ''}`)}${table}${button({ k: 'accept', version: quote.version }, L('Accept the quote', 'Aceptar la cotización'), true)}`);
  return show(L('In progress', 'En camino'), title(L('We are working on it', 'Estamos en eso'), L('You will get a message with the next step.', 'Te llega un mensaje con el siguiente paso.')));
}

/** What a form of that page says, if the job still allows it. A page that stayed open since yesterday can say something old. */
export function tapFrom(form: URLSearchParams, job: Job): { tap: Tap; text: string } | null {
  const value = Number(form.get('v'));
  const L = (en: string, es: string): string => (job.lang === 'en' ? en : es);
  if (form.get('k') === 'accept' && job.quote?.version === value && job.quote.sent !== undefined && job.quote.accepted === undefined) return { tap: { k: 'accept', version: value }, text: L('Accepted the quote', 'Aceptó la cotización') };
  if (form.get('k') === 'slot' && !job.visit && job.slots.some(({ start }) => start === value)) return { tap: { k: 'slot', start: value }, text: L('Chose a day', 'Eligió el día') };
  return null;
}
