import { useEffect, useRef, useState, type ReactNode } from 'react';
import { clock, shortDate } from '@operations/assistant';
import { AGENTS, type AgentId, type Lang } from '@operations/engine';
import { Agents } from './agents.tsx';
import { Button, Dots, Icon } from './bits.tsx';
import { Connections } from './connections.tsx';
import { useDemo } from './demo/context.ts';
import type { Demo } from './demo/demo.ts';
import type { Office } from './office/office.ts';
import { useDesk } from './desk.ts';
import { JobScreen } from './job.tsx';
import { Jobs } from './jobs.tsx';
import { HOME } from './links.ts';
import { Log } from './log.tsx';
import { Needs } from './needs.tsx';
import { Outside, type Tab } from './outside.tsx';
import { go, link, useRoute, type Screen } from './router.ts';
import { agentName, customerName, whenTo } from './tell.ts';
import { LangContext, useText, word } from './text.ts';

export function App({ office }: { office?: Office }): ReactNode {
  const { lang, place } = useRoute();
  const desk = useDesk();
  const demo = useDemo();
  const [side, setSide] = useState<'company' | 'outside'>('company');
  const [tab, setTab] = useState<Tab>('customer');
  const main = useRef<HTMLElement>(null);
  const waiting = [...desk.state.jobs.values()].reduce((sum, job) => sum + job.open.length, 0);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${place.screen === 'jobs' || place.screen === 'job' ? word('product', lang) : word(place.screen, lang)}${place.screen === 'job' ? '' : place.screen === 'jobs' ? '' : `. ${word('product', lang)}`}`;
  }, [lang, place]);
  // Another place begins at the top. A job begins at its end, and it takes care of that.
  useEffect(() => { if (place.screen !== 'job') main.current?.querySelector('.screen')?.scrollTo({ top: 0 }); }, [place]);

  const decide = (): void => {
    const job = demo?.jobOf();
    if (job) go(lang, { screen: 'job', id: job.id });
    setSide('company');
    setTimeout(() => {
      const card = document.querySelector('.decision');
      card?.scrollIntoView({ block: 'center' });
      card?.querySelector<HTMLElement>('.btn.main')?.focus({ preventScroll: true });
    }, 80);
  };
  /** The first message opens its job, so that nobody has to look for it. After that, the visitor goes where they want. */
  const followed = useRef<string | null>(null);
  const mine = demo?.jobOf()?.id ?? null;
  useEffect(() => {
    if (!mine || followed.current === mine) return;
    const first = followed.current === null && demo?.jobOf()?.messages.length !== 1;
    followed.current = mine;
    if (!first && place.screen !== 'job') go(lang, { screen: 'job', id: mine });
    else if (!first && place.screen === 'job' && place.id !== mine) go(lang, { screen: 'job', id: mine });
  }, [mine, demo, lang, place]);

  return (
    <LangContext value={lang}>
      <a className="skip" href="#main" onClick={(event) => { event.preventDefault(); main.current?.focus(); }}>{word('skipToContent', lang)}</a>
      <Top lang={lang} office={office} />
      {office?.ready && !office.online && <p className="no-line" role="alert">{word('noLine', lang)}</p>}
      <div className={`frame see-${side} ${demo ? '' : 'alone'}`}>
        <div className="app">
          <Nav lang={lang} at={place.screen} waiting={waiting} />
          <main ref={main} id="main" tabIndex={-1}>
            {office && !office.ready ? <p className="screen" role="status"><Dots />{word('loading', lang)}</p> : (
              <>
                {place.screen === 'jobs' && <Jobs />}
                {place.screen === 'job' && <JobScreen id={place.id} />}
                {place.screen === 'needs' && <Needs />}
                {place.screen === 'agents' && <Agents />}
                {place.screen === 'connections' && <Connections />}
                {place.screen === 'log' && <Log />}
              </>
            )}
          </main>
          {demo?.off && <div className="blackout" role="alert"><div><h2>{word('machineOff', lang)}</h2><p>{word('machineOffHint', lang)}</p></div></div>}
        </div>
        {demo && <Outside seen={side === 'outside'} tab={tab} onTab={setTab} onDecide={decide} onShow={() => setSide('company')} onJob={() => { const job = demo.jobOf(); if (job) go(lang, { screen: 'job', id: job.id }); setSide('company'); }} />}
      </div>
      {demo && side === 'company' && !demo.touched && <button type="button" className="strip" onClick={() => { setTab('customer'); setSide('outside'); }}><span>{word('startHere', lang)}</span><b>{word('startNow', lang)}</b></button>}
      {demo && side === 'company' && <TestStrip demo={demo} lang={lang} onOpen={() => { setTab('tests'); setSide('outside'); }} />}
      {demo && (
        <nav className="sides" aria-label={word('whichSide', lang)}>
          <button type="button" aria-pressed={side === 'company'} onClick={() => setSide('company')}>{word('yourSide', lang)}{waiting > 0 && <b className="badge">{waiting}</b>}</button>
          <button type="button" aria-pressed={side === 'outside'} onClick={() => setSide('outside')}>{tab === 'customer' ? word('theirSide', lang) : word('testIt', lang)}</button>
        </nav>
      )}
    </LangContext>
  );
}

/** With one side at a time, what a test says would be out of sight. This line says it, and takes to the result. */
function TestStrip({ demo, lang, onOpen }: { demo: Demo; lang: Lang; onOpen: () => void }): ReactNode {
  const [seen, setSeen] = useState<unknown>(null);
  const { running, ended, results } = demo.bench;
  const note = running?.notes.at(-1);
  const checks = ended ? results[ended] : undefined;
  if (note) return <p className="strip" role="status"><Dots />{note[lang]}</p>;
  if (running || !checks || checks === seen) return null;
  const good = checks.filter(({ ok }) => ok).length;
  return <button type="button" className="strip" onClick={() => { setSeen(checks); onOpen(); }}><Icon name={good === checks.length ? 'check' : 'cross'} /><span>{lang === 'en' ? `The test ended: ${good} of ${checks.length} as expected` : `La prueba terminó: ${good} de ${checks.length} como se esperaba`}</span><b>{word('seeResult', lang)}</b></button>;
}

function Top({ lang, office }: { lang: Lang; office?: Office }): ReactNode {
  const demo = useDemo();
  const { place } = useRoute();
  const t = (key: Parameters<typeof word>[0]): string => word(key, lang);
  return (
    <header className={`top ${office ? 'own' : ''}`}>
      <p className="brand"><b>{t('product')}</b>{demo && <><a href={`${HOME}#${lang}`}>{t('by')}</a><span>{t('invented')}</span></>}</p>
      {demo && <DemoClock demo={demo} lang={lang} />}
      <div className="langs" role="group" aria-label={t('language')}>
        {(['en', 'es'] as const).map((one) => <button key={one} type="button" aria-pressed={lang === one} lang={one} onClick={() => go(one, place, true)}>{one.toUpperCase()}<span className="hidden">{one === 'en' ? ' English' : ' Español'}</span></button>)}
      </div>
      {office && <Button kind="quiet" className="leave" onClick={() => void office.leave()}>{t('leave')}</Button>}
    </header>
  );
}

/** The hour of the demo, and a button that goes to the next moment when something happens. */
function DemoClock({ demo, lang }: { demo: Demo; lang: Lang }): ReactNode {
  useDesk();
  const [, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick((n) => n + 1), 5_000); return () => clearInterval(timer); }, []);
  const now = demo.now();
  const job = demo.jobOf();
  const own = job && !job.closed ? demo.nextMoment(job.id) : null;
  const next = own !== null && own - now > 60_000 ? own : demo.nextMoment();
  const far = next !== null && next - now > 60_000 ? next : null;
  const busy = demo.hurry !== 'no' || demo.off || demo.busy.size > 0 || demo.bench.running !== null;
  const [hour, ...half] = clock(now, demo.zone, lang).split(/(?=\s)/);
  return (
    <div className="clock">
      <time dateTime={new Date(now).toISOString()}><span>{shortDate(now, demo.zone, lang)}</span> <b>{hour}<i>{half}</i></b></time>
      <Button disabled={busy || far === null} onClick={() => { if (far !== null) void demo.jump(far + 1_000); }} title={far === null ? undefined : whenTo(far, now, demo.zone, lang)}><Icon name="next" />{word('skipAhead', lang)}</Button>
    </div>
  );
}

function Nav({ lang, at, waiting }: { lang: Lang; at: Screen; waiting: number }): ReactNode {
  const desk = useDesk();
  const row = useRef<HTMLElement>(null);
  // On a phone the menu is a row that can be longer than the screen: the place where one is has to be seen.
  useEffect(() => {
    const here = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (here && row.current) row.current.scrollLeft = here.offsetLeft - (row.current.clientWidth - here.offsetWidth) / 2;
  }, [at, lang]);
  const items: Exclude<Screen, 'job'>[] = ['jobs', 'needs', 'agents', 'connections', 'log'];
  const lost = Object.values(desk.state.services).some(({ ok }) => !ok);
  return (
    <nav className="nav" ref={row} aria-label={word('menu', lang)}>
      <p className="company-name"><i aria-hidden="true">{desk.state.company.name.charAt(0)}</i>{desk.state.company.name}</p>
      <ul>
        {items.map((screen) => (
          <li key={screen}>
            <a href={link(lang, { screen })} aria-current={at === screen || (screen === 'jobs' && at === 'job') ? 'page' : undefined}>
              {word(screen, lang)}
              {screen === 'needs' && waiting > 0 && <b className="badge">{waiting}</b>}
              {screen === 'connections' && lost && <i className="alarm"><span className="hidden">{word('notAnswering', lang)}</span></i>}
            </a>
          </li>
        ))}
      </ul>
      <Crew lang={lang} />
    </nav>
  );
}

/** The four agents and what each one is doing at this moment. */
function Crew({ lang }: { lang: Lang }): ReactNode {
  const desk = useDesk();
  const { t } = useText();
  const now = new Map<AgentId, string>();
  for (const [id, { by, act }] of desk.busy) {
    const job = desk.state.jobs.get(id);
    if (job && act && !now.has(by)) now.set(by, customerName(job, lang));
  }
  return (
    <ul className="crew">
      {AGENTS.map((agent) => {
        const doing = now.get(agent);
        const off = desk.state.paused.has(agent);
        return <li key={agent} className={off ? 'off' : doing ? 'busy' : ''}><i aria-hidden="true" /><b>{agentName(agent, lang)}</b><span>{off ? t('paused') : doing ? <><Dots />{doing}</> : ''}</span></li>;
      })}
    </ul>
  );
}
