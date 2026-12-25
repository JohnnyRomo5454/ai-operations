import type { ReactNode } from 'react';
import { Empty, Since } from './bits.tsx';
import { DecisionCard } from './decision.tsx';
import { useDesk } from './desk.ts';
import { link } from './router.ts';
import { customerName, whatIsIt } from './tell.ts';
import { useText } from './text.ts';

/** Everything that waits for the owner, from the oldest to the newest. Each one can be decided here. */
export function Needs(): ReactNode {
  const desk = useDesk();
  const { lang, t } = useText();
  const open = [...desk.state.jobs.values()].flatMap((job) => job.open.map((decision) => ({ job, decision }))).sort((a, b) => a.decision.at - b.decision.at);
  const held = [...desk.state.jobs.values()].filter(({ hold, closed }) => hold && !closed);
  return (
    <div className="screen needs">
      <header className="title"><h1>{t('needs')}</h1></header>
      {open.length + held.length === 0 && <Empty title={t('nothingNeeds')}><p>{t('nothingNeedsHint')}</p></Empty>}
      <ul className="queue">
        {open.map(({ job, decision }) => (
          <li key={decision.id}>
            <div className="queue-who"><a href={link(lang, { screen: 'job', id: job.id })}>{customerName(job, lang)}</a><span>{whatIsIt(job, desk.state, lang)}</span><Since at={decision.at} /></div>
            <DecisionCard decision={decision} job={job} />
          </li>
        ))}
        {held.map((job) => (
          <li key={job.id}>
            <div className="queue-who"><a href={link(lang, { screen: 'job', id: job.id })}>{customerName(job, lang)}</a><span>{whatIsIt(job, desk.state, lang)}</span><Since at={job.changed} /></div>
            <p className="held">{t('youHaveIt')} <a href={link(lang, { screen: 'job', id: job.id })}>{t('openJob')}</a></p>
          </li>
        ))}
      </ul>
    </div>
  );
}
