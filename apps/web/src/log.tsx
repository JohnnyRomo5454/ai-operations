import { useMemo, useState, type ReactNode } from 'react';
import { money, type Event, type Job, type Lang, type State, type Who } from '@operations/engine';
import { Button, Empty, Icon } from './bits.tsx';
import { useDesk } from './desk.ts';
import { link } from './router.ts';
import { customerName, deedText, decisionShort, moment, serviceName, settledText, whoName, agentName } from './tell.ts';
import { useText } from './text.ts';

export type Row = { event: Event; job?: Job; what: string; why?: string };

/** Everything that happened, the last thing first. What is only plumbing stays out: that a message left, that a step began. */
export function rowsOf(state: State, zone: string, lang: Lang): Row[] {
  const L = (en: string, es: string): string => (lang === 'en' ? en : es);
  const rows: Row[] = [];
  for (const event of state.log) {
    let what: string | null = null;
    let why: string | undefined;
    if (event.type === 'agent') what = event.on ? L(`Turned ${agentName(event.agent, 'en')} back on`, `Activó otra vez a ${agentName(event.agent, 'es')}`) : L(`Paused ${agentName(event.agent, 'en')}`, `Puso en pausa a ${agentName(event.agent, 'es')}`);
    if (event.type === 'rule') {
      const show = (n: number): string => (event.rule === 'quoteLimit' ? money(n) : String(n));
      const name = ({ quoteLimit: L('the quote limit', 'el límite de las cotizaciones'), discountLimit: L('the discount limit', 'el límite de descuento'), followUps: L('how many times to write again', 'cuántas veces volver a escribir'), followUpHours: L('the hours between messages', 'las horas entre mensajes'), waitSeconds: L('the wait before answering', 'la espera antes de responder'), remindOwnerHours: L('the reminders', 'los recordatorios'), quietFrom: L('the quiet hours', 'las horas de silencio'), quietTo: L('the quiet hours', 'las horas de silencio') })[event.rule];
      what = L(`Changed ${name}: from ${show(event.from)} to ${show(event.to)}`, `Cambió ${name}: de ${show(event.from)} a ${show(event.to)}`);
    }
    if (event.type === 'service') {
      const known = rows.findLast((row) => row.event.type === 'service' && row.event.service === event.service)?.event;
      if (event.ok) what = L(`${serviceName(event.service, 'en')}: answering again`, `${serviceName(event.service, 'es')}: vuelve a responder`);
      else if (!(known?.type === 'service' && !known.ok)) { what = L(`${serviceName(event.service, 'en')}: not answering`, `${serviceName(event.service, 'es')}: no responde`); why = L('Three tries, no answer. Its jobs are waiting.', 'Tres intentos sin respuesta. Sus trabajos esperan.'); }
    }
    if (event.type === 'learned') { what = L(`Taught an answer: ${event.topic.name.en}`, `Enseñó una respuesta: ${event.topic.name.es}`); why = event.topic.answer[lang]; }
    if (event.type === 'forgot') what = L('Removed an answer', 'Quitó una respuesta');
    if (event.type === 'alerted' && event.key.startsWith('day/')) what = L('Sent you the summary of the day', 'Te envió el resumen del día');
    if (event.type === 'alerted' && event.key.startsWith('service/')) what = L('Told you a service isn’t answering', 'Te avisó que un servicio no responde');
    if (what) rows.push({ event, what, why });
  }
  for (const job of state.jobs.values()) {
    const decisions = new Map([...job.open, ...job.settled].map((decision) => [decision.id, decision]));
    for (const event of job.log) {
      if (event.type === 'heard') rows.push({ event, job, what: event.tap ? L('Touched a button', 'Tocó un botón') : L('Wrote', 'Escribió'), why: event.alt?.[lang] ?? event.text });
      else if (event.type === 'said' && event.by === 'owner') rows.push({ event, job, what: L('Wrote', 'Escribió'), why: event.text });
      else if (event.type === 'settled') rows.push({ event, job, what: settledText(event, decisions.get(event.decision), lang) });
      else if (event.type === 'odd_payment') rows.push({ event, job, what: L(`Paid ${money(event.amount)}`, `Pagó ${money(event.amount)}`), why: L(`It doesn’t fit invoice #${event.number}.`, `No coincide con la factura #${event.number}.`) });
      else if (event.type === 'paid') rows.push({ event, job, what: event.by === 'owner' ? L(`Marked ${money(event.amount)} as paid`, `Marcó ${money(event.amount)} como pagado`) : L(`Paid ${money(event.amount)}`, `Pagó ${money(event.amount)}`) });
      else if (event.type === 'hold') { if (!event.on) rows.push({ event, job, what: L('Handed it back to the agents', 'Devolvió la conversación a los agentes') }); else if (job.log.find(({ seq }) => seq === event.seq - 1)?.type !== 'settled') rows.push({ event, job, what: L('Took over', 'Tomó la conversación') }); }
      else if (event.type === 'alerted') { const decision = decisions.get(event.decision ?? ''); if (decision) rows.push({ event, job, what: event.key.endsWith('/0') ? L(`Told you: ${decisionShort(decision, job, 'en').toLowerCase()}`, `Te avisó: ${decisionShort(decision, job, 'es').toLowerCase()}`) : L('Reminded you', 'Te lo recordó') }); }
      else if (['read', 'said', 'asked_owner', 'times', 'booked', 'taken', 'unbooked', 'invoice_ready', 'heard_again', 'paid_again', 'failed', 'refused', 'closed'].includes(event.type) || (event.type === 'quoted' && event.by !== 'owner') || (event.type === 'delivered' && event.repeated)) {
        const told = deedText(event, job, state, zone, lang, event.type === 'asked_owner' ? decisions.get(event.decision.id) : undefined);
        rows.push({ event, job, what: told.title.charAt(0).toUpperCase() + told.title.slice(1), why: told.why });
      }
    }
  }
  return rows.sort((a, b) => b.event.seq - a.event.seq);
}

const WHO: (Who | 'all')[] = ['all', 'desk', 'sales', 'scheduling', 'billing', 'owner', 'customer', 'system'];
const PAGE = 60;
const plain = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function Log(): ReactNode {
  const desk = useDesk();
  const { lang, t, L } = useText();
  const [who, setWho] = useState<Who | 'all'>('all');
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(PAGE);
  const { state, zone, version } = desk;
  // The state is the same object all the time: its version says that there is something new.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => rowsOf(state, zone, lang), [state, zone, lang, version]);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const rows = all.filter(({ event, job, what, why }) => (who === 'all' || event.by === who) && (words.length === 0 || words.every((word) => plain(`${job ? customerName(job, lang) : ''} ${job?.id ?? ''} ${what} ${why ?? ''}`).includes(word))));
  const now = desk.now();

  return (
    <div className="screen log">
      <header className="title">
        <h1>{t('log')}</h1>
        <label className="search"><Icon name="search" /><input type="search" value={query} placeholder={t('search')} aria-label={t('search')} onChange={(event) => { setQuery(event.target.value); setCount(PAGE); }} /></label>
        <Button onClick={() => save(rows, lang)}>{t('download')}</Button>
      </header>
      <div className="filters" role="group" aria-label={t('who')}>
        {WHO.map((one) => <button key={one} type="button" aria-pressed={who === one} onClick={() => { setWho(one); setCount(PAGE); }}>{one === 'all' ? t('everybody') : one === 'customer' ? t('customer') : whoName(one, lang)}</button>)}
      </div>
      {rows.length === 0 ? <Empty title={t('noLog')} /> : (
        <table className="list events">
          <thead><tr><th scope="col">{t('time')}</th><th scope="col">{t('who')}</th><th scope="col">{t('what')}</th><th scope="col">{t('job')}</th></tr></thead>
          <tbody>
            {rows.slice(0, count).map(({ event, job, what, why }) => (
              <tr key={event.seq}>
                <td className="when">{moment(event.at, now, desk.zone, lang)}</td>
                <td className={`by ${event.by}`}>{event.by === 'customer' ? t('customer') : whoName(event.by, lang)}</td>
                <td className="what"><b>{what}</b>{why && <span>{why}</span>}</td>
                <td className="which">{job && <a href={link(lang, { screen: 'job', id: job.id })}>{customerName(job, lang)}</a>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > count && <p className="more"><Button onClick={() => setCount(count + PAGE * 3)}>{t('more')} <span>({rows.length - count})</span></Button></p>}
      {desk.look && rows.length <= count && <p className="more">{L('This is what is open, and what ended in the last 30 days. For something older, look for the customer in Jobs.', 'Esto es lo que está abierto y lo que terminó en los últimos 30 días. Para algo anterior, busca al cliente en Trabajos.')}</p>}
    </div>
  );
}

/** A cell that begins like a formula would be calculated by a spreadsheet, so it gets an apostrophe before. */
const cell = (text: string): string => `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
export function toCsv(rows: readonly Row[], lang: Lang): string {
  const head = lang === 'en' ? ['Time', 'Who', 'Job', 'Customer', 'What', 'Detail'] : ['Hora', 'Quién', 'Trabajo', 'Cliente', 'Qué', 'Detalle'];
  return [head, ...rows.map(({ event, job, what, why }) => [new Date(event.at).toISOString(), whoName(event.by, lang), job?.id ?? '', job ? customerName(job, lang) : '', what, why ?? ''])].map((line) => line.map(cell).join(',')).join('\r\n');
}
function save(rows: readonly Row[], lang: Lang): void {
  const url = URL.createObjectURL(new Blob(['\ufeff', toCsv(rows, lang)], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = lang === 'en' ? 'operations-log.csv' : 'registro-de-operaciones.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
