import { customerName, decisionText, serviceName, whatIsIt } from '@operations/assistant';
import { choicesOf, money, ServiceError, type Alert, type Decision, type Job, type Lang, type Services, type Settlement, type State } from '@operations/engine';
import type { Database, Notes } from './database.ts';

/*
 * The alerts in the phone of the owner, with the buttons to decide. Checked in https://core.telegram.org/bots/api on
 * 25 December 2026: sendMessage, getUpdates, answerCallbackQuery, editMessageText and the 64 bytes of callback_data.
 * It asks Telegram for the answers (getUpdates), so the server does not need a public address for this.
 */

type Options = {
  token: string;
  /** The conversation of the owner. A button pressed in any other one does nothing. */
  chat: string;
  lang: Lang;
  /** The address of the screens. Telegram only takes links that begin with https. */
  url: string;
  db: Database;
  notes: Notes;
  fetch: typeof globalThis.fetch;
  state: () => State;
  settle: (decision: string, settlement: Settlement) => Promise<boolean>;
  wait: (ms: number, signal: AbortSignal) => Promise<void>;
  report: (problem: unknown) => void;
};

/** What can be decided with one touch. The rest needs words or prices, and opens the screen. */
const TOUCH: Partial<Record<Decision['kind'], readonly ('approve' | 'refuse' | 'done' | 'not_yet' | 'seen' | 'take' | 'let')[]>> = { quote: ['approve', 'refuse'], done: ['done', 'not_yet'], note: ['seen', 'take'], person: ['take', 'let'] };
type Touch = NonNullable<(typeof TOUCH)[Decision['kind']]>[number];

type Button = { text: string; callback_data?: string; url?: string };
type Press = { id: string; data?: string; message?: { message_id: number; chat: { id: number }; text?: string } };
type Update = { update_id: number; callback_query?: Press };

export function telegram({ token, chat, lang, url, db, notes, fetch, state, settle, wait, report }: Options): { alerts: Services['alerts']; listen: (signal: AbortSignal) => Promise<void> } {
  const L = (en: string, es: string): string => (lang === 'en' ? en : es);
  const NAMES: Record<Touch, string> = { approve: L('Approve and send', 'Aprobar y enviar'), refuse: L('Reject', 'Rechazar'), done: L('Yes, send the invoice', 'Sí, enviar la factura'), not_yet: L('Not yet', 'Todavía no'), seen: L('Got it', 'Entendido'), take: L('Take over', 'Tomar la conversación'), let: L('Let the agents continue', 'Que sigan los agentes') };
  const DONE: Record<Touch, string> = { approve: L('Approved', 'Aprobada'), refuse: L('Rejected. The conversation is yours', 'Rechazada. La conversación es tuya'), done: L('The invoice is on its way', 'La factura va en camino'), not_yet: L('I’ll ask you again', 'Te vuelvo a preguntar'), seen: L('Read', 'Leído'), take: L('The conversation is yours', 'La conversación es tuya'), let: L('The agents continue', 'Siguen los agentes') };

  /** The address has the token in it, so no error may carry it. */
  async function call(method: string, body: object, { ms = 15_000, signal }: { ms?: number; signal?: AbortSignal } = {}): Promise<unknown> {
    let answer: { ok?: boolean; result?: unknown; error_code?: number } | null;
    let status: number;
    try {
      const limit = AbortSignal.timeout(ms);
      const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, limit]) : limit });
      status = response.status;
      answer = (await response.json().catch(() => null)) as typeof answer;
    } catch {
      throw new ServiceError('down', 'Telegram did not answer');
    }
    if (answer?.ok === true) return answer.result;
    const code = answer?.error_code ?? status;
    throw new ServiceError(code === 429 || code >= 500 ? 'down' : 'refused', `Telegram answered ${code}`);
  }

  const open = (job: string): Button[] => (url.startsWith('https://') ? [{ text: L('Open', 'Abrir'), url: `${url}/#${lang}/job/${job}` }] : []);
  function wording(alert: Alert): { text: string; buttons: Button[][] } {
    if (alert.about === 'decision') {
      const { decision, job, again } = alert;
      const { title, why } = decisionText(decision, job, state(), lang);
      const said = decision.kind === 'answer' || decision.kind === 'note' || decision.kind === 'person' ? job.messages.findLast(({ from }) => from === 'customer')?.text : undefined;
      const text = [`${again ? L('Still waiting. ', 'Todavía te espera. ') : ''}${title}`, `${customerName(job, lang)}. ${whatIsIt(job, state(), lang)}`, ...lines(job, decision, lang), ...(said ? [`«${said.slice(0, 600)}»`] : []), why].join('\n');
      const touches = (TOUCH[decision.kind] ?? []).filter((how) => choicesOf(decision).includes(how)).map((how): Button => ({ text: NAMES[how], callback_data: `${how}:${decision.id}` }));
      return { text, buttons: [touches, open(job.id)].filter((row) => row.length > 0) };
    }
    if (alert.about === 'service') return { text: L(`${serviceName(alert.service, 'en')}: not answering. ${alert.waiting} ${alert.waiting === 1 ? 'job is' : 'jobs are'} waiting, and they continue by themselves when it is back.`, `${serviceName(alert.service, 'es')}: no responde. ${alert.waiting} ${alert.waiting === 1 ? 'trabajo espera' : 'trabajos esperan'}, y siguen solos cuando vuelva.`), buttons: [] };
    const { wrote, answered, booked, paid, waiting } = alert.summary;
    return { text: L(`Today: ${wrote} customers wrote, ${answered} answers, ${booked} dates booked, ${money(paid)} received. Waiting for you: ${waiting}.`, `Hoy: escribieron ${wrote} clientes, ${answered} respuestas, ${booked} fechas agendadas, ${money(paid)} recibidos. Te esperan: ${waiting}.`), buttons: [] };
  }

  const known = db.prepare("SELECT ref FROM done WHERE service = 'alerts' AND key = ?");
  const add = db.prepare("INSERT INTO done (service, key, ref, at) VALUES ('alerts', ?, ?, ?) ON CONFLICT DO NOTHING");
  const alerts: Services['alerts'] = {
    async tell(alert) {
      const before = known.get(alert.key) as { ref: string } | undefined;
      if (before) return { ref: before.ref, repeated: true };
      const { text, buttons } = wording(alert);
      const sent = (await call('sendMessage', { chat_id: chat, text: text.slice(0, 4_096), ...(buttons.length > 0 ? { reply_markup: { inline_keyboard: buttons } } : {}) })) as { message_id?: number } | undefined;
      const ref = String(sent?.message_id ?? alert.key);
      // Telegram has no key of its own: with a power cut exactly here, this alert could arrive twice.
      add.run(alert.key, ref, Date.now());
      return { ref };
    },
  };

  async function press({ id, data = '', message }: Press): Promise<void> {
    if (String(message?.chat.id) !== chat) return void (await call('answerCallbackQuery', { callback_query_id: id }).catch(() => undefined));
    const [how = '', decision = ''] = data.split(':');
    const allowed = Object.values(TOUCH).some((touches) => touches.includes(how as Touch));
    const done = allowed && (await settle(decision, { how: how as Touch }));
    const result = done ? DONE[how as Touch] : L('It was already decided', 'Ya estaba decidido');
    // The buttons go away, so that nobody presses them again. Whether it can or not, the decision is already saved.
    await call('answerCallbackQuery', { callback_query_id: id, text: result.slice(0, 200) }).catch(() => undefined);
    if (message) await call('editMessageText', { chat_id: chat, message_id: message.message_id, text: `${message.text ?? ''}\n\n${done ? '✓ ' : ''}${result}`.slice(0, 4_096) }).catch(() => undefined);
  }

  return {
    alerts,
    async listen(signal) {
      let offset = Number(notes.get('telegram') ?? '0');
      let good = true;
      while (!signal.aborted) {
        try {
          const updates = (await call('getUpdates', { offset, timeout: 25, allowed_updates: ['callback_query'] }, { ms: 35_000, signal })) as Update[];
          for (const update of updates) {
            if (update.callback_query) await press(update.callback_query);
            // Only after doing it. If it could not be saved, the same touch comes again.
            offset = update.update_id + 1;
            notes.set('telegram', String(offset));
          }
          good = true;
        } catch (problem) {
          if (signal.aborted) return;
          // Said once, and not every five seconds.
          if (good) report(problem);
          good = false;
          await wait(5_000, signal);
        }
      }
    },
  };
}

/** The amounts, when that is what has to be decided. */
function lines(job: Job, decision: Decision, lang: Lang): string[] {
  if (decision.kind !== 'quote' || !job.quote) return [];
  return job.quote.lines.map(({ name, qty, cents }) => `${name[lang]}: ${qty} × ${cents === null ? '?' : money(cents)}`);
}

