import { useEffect, useRef, type ReactNode } from 'react';
import { Button, Dots, Icon } from './bits.tsx';
import { useDemo } from './demo/context.ts';
import { TRIALS } from './demo/trials.ts';
import { useDesk } from './desk.ts';
import { go } from './router.ts';
import { useText } from './text.ts';

/** Ways to put the system in trouble. What it answers is counted in the events of the job, when the test ends. */
export function BenchPanel({ seen, onShow }: { seen: boolean; onShow: () => void }): ReactNode {
  useDesk();
  const demo = useDemo();
  const { lang, t, L } = useText();
  const panel = useRef<HTMLDivElement>(null);
  const running = demo?.bench.running;
  const mark = running ? `${running.id}/${running.notes.length}` : `${demo?.bench.ended ?? ''}/end`;
  // What the test says is always in view: it grows under its title, and the panel is not so tall.
  useEffect(() => {
    const box = panel.current;
    const row = box?.querySelector(`[data-trial="${mark.split('/')[0]}"]`);
    if (!box || !row) return;
    const [room, own] = [box.getBoundingClientRect(), row.getBoundingClientRect()];
    if (own.bottom > room.bottom) box.scrollTop += own.bottom - room.bottom + 8;
    else if (own.top < room.top) box.scrollTop -= room.top - own.top + 8;
  }, [mark, seen]);
  if (!demo) return null;
  const { bench } = demo;
  return (
    <div className="bench" ref={panel}>
      <p className="bench-lead">{L('Each test makes its own customer and puts the system in trouble. What happens is seen on the screen of the company.', 'Cada prueba crea su propio cliente y mete al sistema en problemas. Lo que pasa se ve en la pantalla de la empresa.')}</p>
      <ul>
        {TRIALS.map((trial) => {
          const now = bench.running?.id === trial.id ? bench.running : null;
          const checks = bench.results[trial.id];
          return (
            <li key={trial.id} data-trial={trial.id}>
              <div className="trial">
                <div><h2>{trial.title[lang]}</h2><p>{trial.what[lang]}</p></div>
                {now
                  ? <span className="running"><Dots /><span className="hidden">{t('working')}</span></span>
                  : <Button disabled={bench.running !== null || demo.off || demo.hurry !== 'no'} aria-label={L(`Try: ${trial.title.en}`, `Probar: ${trial.title.es}`)} onClick={() => { onShow(); void bench.run(trial, { lang, show: (job) => go(lang, job ? { screen: 'job', id: job } : { screen: 'jobs' }) }); }}>{checks ? L('Again', 'Otra vez') : L('Try', 'Probar')}</Button>}
              </div>
              <div role="status">
                {now && <ol className="notes">{now.notes.map((note, index) => <li key={note.en} className={index === now.notes.length - 1 ? 'last-note' : undefined}>{note[lang]}</li>)}</ol>}
                {checks && <ul className="checks">{checks.map(({ ok, text }) => <li key={text.en} className={ok ? 'good' : 'bad'}><Icon name={ok ? 'check' : 'cross'} /><span>{text[lang]}</span></li>)}</ul>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
