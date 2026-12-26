import { useId, useState, type ReactNode } from 'react';
import { dayAt, money, readMoney, type AgentId, type Rules, type State } from '@operations/engine';
import { Button, Switch } from './bits.tsx';
import { useDesk } from './desk.ts';
import { agentName, topicText } from './tell.ts';
import { useText } from './text.ts';

/** What an agent did since the day began, counted from the events. */
export function dayOfAgent(state: State, agent: AgentId, from: number): { read: number; asked: number; money: number; booked: number; reminded: number } {
  const count = { read: 0, asked: 0, money: 0, booked: 0, reminded: 0 };
  for (const job of state.jobs.values()) {
    if (job.changed < from) continue;
    for (const event of job.log) {
      if (event.at < from) continue;
      if (event.by === agent) {
        if (event.type === 'read') count.read += 1;
        if (event.type === 'said' && event.lines.some(({ say }) => say === 'visit_soon')) count.reminded += 1;
        if (event.type === 'asked_owner') count.asked += 1;
        if (event.type === 'booked') count.booked += 1;
        if (event.type === 'said' && event.card?.kind === 'quote') count.money += event.lines.reduce((sum, line) => sum + (line.say === 'quote' ? line.total : 0), 0);
      }
      if (agent === 'billing' && event.type === 'paid') count.money += event.amount;
    }
  }
  return count;
}

export function Agents(): ReactNode {
  const desk = useDesk();
  const { lang, t, L } = useText();
  const { state } = desk;
  const from = dayAt(desk.now(), desk.zone, 0, 0);
  const times = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

  const cards: { agent: AgentId; does: string; today: string; alone: ReactNode[]; asks: ReactNode[]; never: string[] }[] = [
    (() => {
      const day = dayOfAgent(state, 'desk', from);
      return {
        agent: 'desk' as const,
        does: L('Reads every message and answers what you allow.', 'Lee cada mensaje y responde lo que tú le permites.'),
        today: `${times(day.read, L('message read', 'mensaje leído'), L('messages read', 'mensajes leídos'))}, ${times(day.asked, L('passed to you', 'te lo pasó'), L('passed to you', 'te los pasó'))}`,
        alone: [L(`${state.topics.length} topics, with the answers you wrote`, `${state.topics.length} temas, con las respuestas que tú escribiste`), L('What is missing for a quote', 'Lo que falta para una cotización'), <RuleLine key="wait" rule="waitSeconds" kind="count" max={3600} before={L('Waits', 'Espera')} after={state.rules.waitSeconds === 1 ? L('second before answering, in case they are still typing', 'segundo antes de responder, por si todavía escriben') : L('seconds before answering, in case they are still typing', 'segundos antes de responder, por si todavía escriben')} />],
        asks: [L('When a question isn’t among its topics', 'Si una pregunta no está entre sus temas'), L('When someone asks for a person', 'Si alguien pide una persona')],
        never: [L('Answers a complaint, or talks about damages', 'Responde un reclamo ni habla de daños'), L('Says it’s a person', 'Dice que es una persona')],
      };
    })(),
    (() => {
      const day = dayOfAgent(state, 'sales', from);
      return {
        agent: 'sales' as const,
        does: L('Writes quotes from your price list and follows up on them.', 'Escribe las cotizaciones con tu lista de precios y les da seguimiento.'),
        today: `${money(day.money)} ${L('in quotes', 'en cotizaciones')}, ${times(day.asked, L('asked you', 'te preguntó'), L('asked you', 'te preguntó'))}`,
        alone: [<RuleLine key="limit" rule="quoteLimit" kind="money" before={L('Sends quotes up to', 'Envía cotizaciones de hasta')} />, <RuleLine key="follow" rule="followUps" kind="count" max={5} before={L('Writes again', 'Vuelve a escribir')} after={state.rules.followUps === 1 ? L('time at most when nobody answers', 'vez como máximo si nadie responde') : L('times at most when nobody answers', 'veces como máximo si nadie responde')} />, <RuleLine key="hours" rule="followUpHours" kind="count" min={1} max={240} before={L('Waits', 'Espera')} after={L('hours between messages', 'horas entre un mensaje y otro')} />],
        asks: [L('For a quote above that amount', 'Si una cotización pasa de ese monto'), L('For work that isn’t in your price list', 'Si un trabajo no está en tu lista de precios'), <RuleLine key="off" rule="discountLimit" kind="percent" max={50} before={L('For a discount above', 'Para un descuento de más de')} />],
        never: [L('Invents a price, or does the math: code does it', 'Inventa un precio ni hace la suma: la hace el código'), L('Changes an accepted quote', 'Cambia una cotización aceptada')],
      };
    })(),
    (() => {
      const day = dayOfAgent(state, 'scheduling', from);
      return {
        agent: 'scheduling' as const,
        does: L('Finds a day when a crew is free, and looks after it.', 'Encuentra un día con un equipo libre y se encarga de él.'),
        today: `${times(day.booked, L('date booked', 'fecha agendada'), L('dates booked', 'fechas agendadas'))}, ${times(day.reminded, L('reminder', 'recordatorio'), L('reminders', 'recordatorios'))}`,
        alone: [L('Offers the free days and books the one they choose', 'Ofrece los días libres y agenda el que elijan'), L('Moves or cancels up to 24 hours before', 'Mueve o cancela hasta 24 horas antes'), L('Reminds the customer the day before', 'Le recuerda al cliente el día antes')],
        asks: [L('For a change with less than 24 hours', 'Si es un cambio con menos de 24 horas'), L('If the work is done, when the last day ends', 'Si el trabajo terminó, al final del último día')],
        never: [L('Gives the same crew to two jobs', 'Le da el mismo equipo a dos trabajos'), L('Writes first at night', 'Escribe primero de noche')],
      };
    })(),
    (() => {
      const day = dayOfAgent(state, 'billing', from);
      return {
        agent: 'billing' as const,
        does: L('Sends the invoice, reminds, and closes the job when it’s paid.', 'Envía la factura, la recuerda y cierra el trabajo cuando se paga.'),
        today: `${money(day.money)} ${L('received', 'recibidos')}`,
        alone: [L('Sends the invoice for the accepted amount, to the cent', 'Envía la factura por el monto aceptado, al centavo'), L('Reminds every 3 days', 'La recuerda cada 3 días')],
        asks: [L('When an invoice isn’t paid', 'Si una factura no se paga'), L('When a payment doesn’t match', 'Si un pago no coincide')],
        never: [L('Sends an invoice before you say the work is done', 'Envía una factura antes de que digas que el trabajo terminó'), L('Gives money back', 'Devuelve dinero')],
      };
    })(),
  ];

  return (
    <div className="screen agents">
      <header className="title"><h1>{t('agents')}</h1></header>
      {cards.map(({ agent, does, today, alone, asks, never }) => {
        const on = !state.paused.has(agent);
        const name = agentName(agent, lang);
        return (
          <section key={agent} className={`agent ${on ? '' : 'off'}`} aria-label={name}>
            <header>
              <div><h2>{name}</h2><p>{does}</p></div>
              <p className="agent-today"><b>{t('today')}</b>{today}</p>
              <div className="agent-switch"><span>{on ? t('working1') : t('paused')}</span><Switch on={on} label={L(`${name} works`, `${name} trabaja`)} onChange={(next) => void desk.setAgent(agent, next)} /></div>
            </header>
            {!on && <p className="paused-note">{t('pausedHint')}</p>}
            <div className="powers">
              <div><h3>{t('alone')}</h3><ul>{alone.map((one, i) => <li key={i}>{one}</li>)}</ul></div>
              <div className="ask"><h3>{t('asks')}</h3><ul>{asks.map((one, i) => <li key={i}>{one}</li>)}</ul></div>
              <div><h3>{t('never')}</h3><ul>{never.map((one, i) => <li key={i}>{one}</li>)}</ul></div>
            </div>
            {agent === 'desk' && <Topics />}
          </section>
        );
      })}
    </div>
  );
}

/** One limit of the owner, that can be changed where it is read. It is saved when it is written. */
function RuleLine({ rule, kind, before, after, min = 0, max = 100_000_000 }: { rule: keyof Rules; kind: 'money' | 'count' | 'percent'; before: string; after?: string; min?: number; max?: number }): ReactNode {
  const desk = useDesk();
  const { L } = useText();
  const value = desk.state.rules[rule];
  const show = (n: number): string => (kind === 'money' ? money(n).slice(1).replace(/\.00$/, '') : String(n));
  /** What is being written. Without it, what is seen is what is saved. */
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const id = useId();
  const text = draft ?? show(value);
  const save = (): void => {
    if (draft === null) return;
    const next = kind === 'money' ? readMoney(draft) : /^\d{1,4}$/.test(draft.trim()) ? Number(draft) : null;
    if (next === null || next < min || next > max) { setBad(true); return; }
    setBad(false);
    setDraft(null);
    if (next !== value) void desk.setRule(rule, next);
  };
  return (
    <span className="rule">
      <label htmlFor={id}>{before}</label>{' '}
      <span className={`money-box ${kind}`}>{kind === 'money' && <i>$</i>}<input id={id} inputMode={kind === 'money' ? 'decimal' : 'numeric'} autoComplete="off" value={text} aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-bad` : undefined} onChange={(event) => setDraft(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); save(); } }} />{kind === 'percent' && <i>%</i>}</span>{' '}
      {after}
      {bad && <span className="error" id={`${id}-bad`} role="alert">{L(`Between ${show(min)} and ${show(max)}`, `Entre ${show(min)} y ${show(max)}`)}</span>}
    </span>
  );
}

function Topics(): ReactNode {
  const desk = useDesk();
  const { lang, t } = useText();
  const { topics, company } = desk.state;
  return (
    <details className="topics">
      <summary>{t('answers')} <b>{topics.length}</b></summary>
      <dl>
        {[...topics].sort((a, b) => Number(b.learned ?? false) - Number(a.learned ?? false)).map((topic) => (
          <div key={topic.id}>
            <dt>{topic.name[lang]}{topic.learned && <span className="learned">{t('fromYou')}</span>}</dt>
            <dd>{topicText(topic, company, lang)}{topic.learned && <Button kind="quiet" onClick={() => void desk.forget(topic.id)}>{t('remove')}</Button>}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
