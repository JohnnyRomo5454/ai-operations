import { useState, type ReactNode } from 'react';
import { money, type Job } from '@operations/engine';
import { Dots, Empty, Icon, Since, Button } from './bits.tsx';
import { useDesk, type Desk } from './desk.ts';
import { go, link } from './router.ts';
import { ballName, ballOf, customerName, doingText, neededText, stageName, whatIsIt, agentName, type Ball } from './tell.ts';
import { useText, type Word } from './text.ts';

const GROUPS = ['all', 'you', 'working', 'customer', 'date', 'closed'] as const;
type Group = (typeof GROUPS)[number];
const LABEL: Record<Group, Word> = { all: 'all', you: 'withYou', working: 'working', customer: 'withCustomer', date: 'scheduled', closed: 'closed' };
const groupOf = (ball: Ball): Group => (ball.with === 'agent' || ball.with === 'service' ? 'working' : ball.with === 'nobody' ? 'closed' : ball.with);

const plain = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ROWS = 40;

/** What needs the owner goes first, then what moved last, and what is closed at the end. */
function listOf(desk: Desk): { job: Job; ball: Ball }[] {
  const now = desk.now();
  const weight = ({ ball }: { ball: Ball }): number => (ball.with === 'you' ? 0 : ball.with === 'nobody' ? 2 : 1);
  return [...desk.state.jobs.values()].map((job) => ({ job, ball: ballOf(job, desk.state, now) })).sort((a, b) => weight(a) - weight(b) || b.job.changed - a.job.changed);
}

export function Jobs(): ReactNode {
  const desk = useDesk();
  const { lang, t, L } = useText();
  const [group, setGroup] = useState<Group>('all');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState(ROWS);

  const list = listOf(desk);
  const counts = new Map<Group, number>([['all', list.length]]);
  for (const { ball } of list) counts.set(groupOf(ball), (counts.get(groupOf(ball)) ?? 0) + 1);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const shown = list.filter(({ job, ball }) => (group === 'all' || groupOf(ball) === group) && (words.length === 0 || words.every((word) => plain(`${customerName(job, lang)} ${job.phone} ${job.id} ${whatIsIt(job, desk.state, lang)} ${job.address ?? ''}`).includes(word))));

  return (
    <div className="screen jobs">
      <header className="title">
        <h1>{t('jobs')}</h1>
        <label className="search"><Icon name="search" /><input type="search" value={query} placeholder={t('search')} aria-label={t('search')} onChange={(event) => { setQuery(event.target.value); setRows(ROWS); }} /></label>
      </header>
      <div className="filters" role="group" aria-label={t('waitingFor')}>
        {GROUPS.map((one) => (
          <button key={one} type="button" aria-pressed={group === one} className={one === 'you' && (counts.get('you') ?? 0) > 0 ? 'you' : undefined} onClick={() => { setGroup(one); setRows(ROWS); }}>
            {t(LABEL[one])} <b>{counts.get(one) ?? 0}</b>
          </button>
        ))}
      </div>
      {list.length === 0 ? <Empty title={t('firstJob')}><p>{t('firstJobHint')}</p></Empty> : shown.length === 0 ? (
        <Empty title={t('noJobs')}><p>{t('noJobsHint')}</p><Button onClick={() => { setQuery(''); setGroup('all'); }}>{t('seeAll')}</Button></Empty>
      ) : (
        <table className="list">
          <thead><tr><th scope="col">{t('customer')}</th><th scope="col">{t('stage')}</th><th scope="col">{t('waitingFor')}</th><th scope="col" className="number">{t('value')}</th><th scope="col" className="number">{t('last')}</th></tr></thead>
          <tbody>
            {shown.slice(0, rows).map(({ job, ball }) => {
              const doing = desk.busy.get(job.id);
              const first = job.open[0];
              return (
                <tr key={job.id} className={ball.with === 'nobody' ? 'closed' : ball.with === 'you' ? 'yours' : undefined} onClick={(event) => { if (!(event.target as Element).closest('a')) go(lang, { screen: 'job', id: job.id }); }}>
                  <td className="who"><a href={link(lang, { screen: 'job', id: job.id })}>{customerName(job, lang)}</a><span>{whatIsIt(job, desk.state, lang)}</span></td>
                  <td className="stage">{stageName(job, lang)}</td>
                  <td className="ball">
                    {doing ? <span className="doing"><Dots />{agentName(doing.by, lang)} {doingText(doing.act, lang)}</span>
                      : ball.with === 'you' ? <><b className="you-tag">{t('you')}</b><span>{first ? neededText(first, lang) : L('You have the conversation', 'Tienes la conversación')}</span></>
                      : ball.with === 'service' ? <span className="bad">{ballName(ball, desk.state, job, desk.zone, lang)}</span>
                      : <span>{ballName(ball, desk.state, job, desk.zone, lang)}</span>}
                  </td>
                  <td className="number value">{typeof job.quote?.total === 'number' ? money(job.quote.total) : ''}</td>
                  <td className="number last"><Since at={job.changed} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {shown.length > rows && <p className="more"><Button onClick={() => setRows(rows + ROWS * 2)}>{t('more')} <span>({shown.length - rows})</span></Button></p>}
      {desk.look && list.length > 0 && (group === 'all' || group === 'closed') && <Older key={query} look={desk.look} query={query} />}
    </div>
  );
}

/** Jobs that ended long ago are not in the screen, so that it opens fast. This brings the ones that have the words of the search. */
function Older({ look, query }: { look: (text: string) => Promise<number>; query: string }): ReactNode {
  const { t, L } = useText();
  const [found, setFound] = useState<number | 'looking' | 'failed' | null>(null);
  const search = (): void => {
    setFound('looking');
    look(query).then(setFound, () => setFound('failed'));
  };
  return (
    <p className="more" role="status">
      {typeof found === 'number' ? <span>{found === 0 ? L('None of the older ones matches', 'Ninguno de los anteriores coincide') : L(`${found} of the older ones, now in the list`, `${found} de los anteriores, ya en la lista`)}</span>
        : <><Button disabled={found === 'looking'} onClick={search}>{found === 'looking' && <Dots />}{t('older')}</Button>{found === 'failed' && <span className="error">{L('The server did not answer. Try again.', 'El servidor no respondió. Prueba otra vez.')}</span>}</>}
    </p>
  );
}
