import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { money, RETRY, type Job } from '@operations/engine';
import { Button, Dots, Empty, Hour, Icon } from './bits.tsx';
import { DecisionCard, QuoteTable } from './decision.tsx';
import { useDemo } from './demo/context.ts';
import { useDesk } from './desk.ts';
import { phaseOf, PHASES, turnsOf, type Cause, type Deed, type Turn } from './record.ts';
import { go, link } from './router.ts';
import { agentName, ballOf, causeText, comingUp, customerName, dayOf, deedText, doingText, stageName, whatIsIt, wordsOf } from './tell.ts';
import { useText } from './text.ts';

export function JobScreen({ id }: { id: string }): ReactNode {
  const desk = useDesk();
  const demo = useDemo();
  const job = desk.state.jobs.get(id);
  if (!job) return desk.look ? <Missing key={id} id={id} look={desk.look} /> : <NotHere demo={demo !== null} />;
  return <Record key={id} job={job} />;
}

function NotHere({ demo }: { demo: boolean }): ReactNode {
  const { lang, t } = useText();
  return <div className="screen"><Empty whole title={t('notFound')}><p>{t(demo ? 'notFoundDemo' : 'notFoundHint')}</p><Button onClick={() => go(lang, { screen: 'jobs' })}>{t('seeAll')}</Button></Empty></div>;
}

/** A link to a job that ended long ago: the screen does not have it, and the server does. */
function Missing({ id, look }: { id: string; look: (text: string) => Promise<number> }): ReactNode {
  const { t } = useText();
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    let here = true;
    void look(id).catch(() => 0).then(() => { if (here) setLooked(true); });
    return () => { here = false; };
  }, [id, look]);
  return looked ? <NotHere demo={false} /> : <p className="screen" role="status"><Dots />{t('looking')}</p>;
}

function Record({ job }: { job: Job }): ReactNode {
  const desk = useDesk();
  const { lang, t, L } = useText();
  const { state, zone } = desk;
  const now = desk.now();
  const turns = turnsOf(job);
  const doing = desk.busy.get(job.id);
  const ball = ballOf(job, state, now);
  const coming = doing ? null : comingUp(job, state, now, zone, lang);
  const phase = phaseOf(job);
  const box = useRef<HTMLDivElement>(null);
  const { far, toEnd } = useFollow(box, `${job.log.length}/${doing?.act ?? ''}`);

  return (
    <div className="screen job" ref={box}>
      <header className="job-head">
        <a className="crumb" href={link(lang, { screen: 'jobs' })}><Icon name="back" />{t('jobs')}</a>
        <div className="job-title">
          <div>
            <h1>{customerName(job, lang)}</h1>
            <p>{whatIsIt(job, state, lang)}{job.address ? `. ${job.address}` : ''}</p>
          </div>
          <div className="job-value">
            {typeof job.quote?.total === 'number' ? <><b>{money(job.quote.total)}</b><span>{t('beforeTax')}</span></> : <span>{t('noPrice')}</span>}
          </div>
          {!job.closed && !job.hold && <Button onClick={() => void desk.takeOver(job.id)}>{t('takeOver')}</Button>}
        </div>
        <ol className={`phases ${job.closed && job.closed.as !== 'paid' ? 'over' : ''}`} aria-label={t('stage')}>
          {PHASES.map((name, index) => {
            const state = index < phase ? 'done' : index === phase && !job.closed ? (ball.with === 'you' ? 'now you' : 'now') : 'later';
            return <li key={name} className={state} aria-current={state.startsWith('now') ? 'step' : undefined}>{t(name)}</li>;
          })}
        </ol>
        {job.closed && <p className="closed-note">{stageName(job, lang)}</p>}
      </header>
      <div className="story" role="region" tabIndex={0} aria-label={t('story')}>
      <div className="cols"><h2>{t('happened')}</h2><h2>{t('didAndWhy')}</h2></div>
      <ol className="turns">
        {turns.map((turn, index) => <TurnRow key={turn.key} turn={turn} before={turns[index - 1]} job={job} last={index === turns.length - 1} />)}
      </ol>
      <footer className="job-foot">
        <p className="live" role="status">{doing ? <><Dots />{agentName(doing.by, lang)} {doingText(doing.act, lang)}</> : null}</p>
        {coming && <p className={`coming ${ball.with === 'you' ? 'yours' : ''}`}>{coming}</p>}
        {job.invoice?.ref && job.paid === undefined && !job.closed && !doing && <p className="by-hand">{L('Did they pay in another way?', '¿Pagó de otra forma?')} <Button onClick={() => void desk.markPaid(job.id)}>{t('markPaid')}</Button></p>}
        {job.hold && !job.closed && <Composer job={job} />}
      </footer>
      {far && <button type="button" className="to-latest" onClick={toEnd}>{t('toLatest')}</button>}
      </div>
    </div>
  );
}

/** Stays at the end while new things arrive, unless the person went up to read. Then it only says that there is more. */
function useFollow(box: React.RefObject<HTMLDivElement | null>, mark: string): { far: boolean; toEnd: () => void } {
  const near = useRef(true);
  const [far, setFar] = useState(false);
  /** With room, only the story moves. In a small panel, everything does. */
  const mover = (): Element | null => {
    const story = box.current?.querySelector('.story') ?? null;
    return story && getComputedStyle(story).overflowY === 'auto' ? story : box.current;
  };
  useEffect(() => {
    const parts = [box.current, box.current?.querySelector('.story')].filter((part): part is Element => part instanceof Element);
    const look = (): void => {
      const element = mover();
      if (!element) return;
      near.current = element.scrollHeight - element.scrollTop - element.clientHeight < 160;
      if (near.current) setFar(false);
    };
    for (const part of parts) part.addEventListener('scroll', look, { passive: true });
    return () => { for (const part of parts) part.removeEventListener('scroll', look); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it only reads the box, that is always the same
  }, [box]);
  const first = useRef(true);
  const toEnd = (): void => {
    const element = mover();
    element?.scrollTo({ top: element.scrollHeight, behavior: first.current || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  useLayoutEffect(() => {
    if (near.current) toEnd();
    else setFar(true);
    first.current = false;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it moves when there is something new, and only then
  }, [mark]);
  return { far, toEnd };
}

function TurnRow({ turn, before, job, last }: { turn: Turn; before?: Turn; job: Job; last: boolean }): ReactNode {
  const desk = useDesk();
  const { lang } = useText();
  const at = turn.causes[0]?.at ?? turn.deeds[0]?.at ?? job.at;
  const old = before?.causes[0]?.at ?? before?.deeds[0]?.at;
  // The day is said when it changes, and not in every line.
  const dayAt = (moment: number): string => dayOf(moment, desk.now(), desk.zone, lang);
  const day = dayAt(at);
  // What waits for the owner goes at the end, where it is seen: what the agents did meanwhile is not more important.
  const waits = ({ decision }: Deed): boolean => decision !== undefined && job.open.some(({ id }) => id === decision.id);
  const deeds = [...turn.deeds.filter((deed) => !waits(deed)), ...turn.deeds.filter(waits)];
  const newDay = dayAt(old ?? desk.now()) !== day;
  return (
    <>
      {newDay && <li className="day"><span>{day.charAt(0).toUpperCase() + day.slice(1)}</span></li>}
      <li className={`turn ${last ? 'last' : ''}`}>
        <div className="causes">{turn.causes.map((cause) => <CauseRow key={cause.key} cause={cause} job={job} />)}</div>
        <ol className="deeds">{deeds.map((deed) => <DeedRow key={deed.key} deed={deed} job={job} />)}</ol>
      </li>
    </>
  );
}

function CauseRow({ cause, job }: { cause: Cause; job: Job }): ReactNode {
  const { lang, t, L } = useText();
  if (cause.kind !== 'message') return <p className={`cause ${cause.kind === 'paid' && cause.owner ? 'owner' : cause.kind}`}><b>{causeText(cause, job, lang)}</b><Hour at={cause.at} /></p>;
  const { message } = cause;
  const theirs = message.from === 'customer';
  const name = message.from === 'customer' ? customerName(job, lang) : message.from === 'owner' ? t('you') : agentName(message.from, lang);
  return (
    <article className={`message ${theirs ? 'theirs' : message.from === 'owner' ? 'owner' : 'ours'}`}>
      <header><b>{name}</b><Hour at={message.at} /></header>
      <p>{wordsOf(message, lang, !message.alt)}</p>
      {!theirs && message.dropped && <small className="state">{message.dropped === 'taken' ? L('Not sent: you took over', 'No se envió: tomaste la conversación') : message.dropped === 'refused' ? L('Not sent: the message service said no', 'No se envió: el servicio de mensajes dijo que no') : L('It didn’t arrive', 'No llegó')}</small>}
      {!theirs && !message.dropped && message.sent === undefined && <small className="state">{L('Sending', 'Enviando')}</small>}
    </article>
  );
}

function DeedRow({ deed, job }: { deed: Deed; job: Job }): ReactNode {
  const desk = useDesk();
  const { lang, L } = useText();
  const { event, decision, tries } = deed;
  if (event.type === 'asked_owner' && decision && !decision.settled && job.open.some(({ id }) => id === decision.id)) return <li className="deed open"><DecisionCard decision={decision} job={job} /></li>;
  const told = deedText(event, job, desk.state, desk.zone, lang, decision);
  const attempts = tries?.map((_one, index) => {
    const wait = RETRY[index];
    return wait === undefined ? L(`Try ${index + 1}: no answer. It stops insisting and checks now and then.`, `Intento ${index + 1}: sin respuesta. Deja de insistir y revisa cada tanto.`) : L(`Try ${index + 1}: no answer. Next try in ${wait / 1000} seconds.`, `Intento ${index + 1}: sin respuesta. El siguiente, en ${wait / 1000} segundos.`);
  });
  return (
    <li className={`deed ${told.tone}`}>
      <Icon name={told.tone === 'bad' ? 'cross' : told.tone === 'you' ? 'hand' : told.tone === 'note' ? 'repeat' : 'check'} />
      <div>
        <p className="deed-title">{told.agent && <b>{agentName(told.agent, lang)} </b>}{told.title}</p>
        {told.why && <p className="why">{told.why}</p>}
        {attempts && <ul className="tries">{attempts.map((text) => <li key={text}>{text}</li>)}</ul>}
        {event.type === 'quoted' && !job.open.some(({ version }) => version === event.version) && <QuoteTable lines={event.lines} off={event.off} total={event.total} />}
      </div>
      <Hour at={deed.at} />
    </li>
  );
}

function Composer({ job }: { job: Job }): ReactNode {
  const desk = useDesk();
  const { t } = useText();
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, []);
  const send = (event?: FormEvent): void => {
    event?.preventDefault();
    if (!text.trim()) return;
    void desk.write(job.id, text);
    setText('');
  };
  return (
    <form className="composer" onSubmit={send}>
      <label className="field">{t('writeAs')}<textarea ref={field} rows={2} maxLength={1_000} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event); }} /></label>
      <div className="actions">
        <Button kind="main" type="submit">{t('send')}</Button>
        <Button onClick={() => void desk.giveBack(job.id)}>{t('giveBack')}</Button>
        <Button kind="quiet" onClick={() => void desk.close(job.id)}>{t('closeJob')}</Button>
      </div>
    </form>
  );
}

