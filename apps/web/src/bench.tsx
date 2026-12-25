import { useState, type ReactNode } from 'react';
import type { Both } from '@operations/engine';
import { Button, Dots, Icon } from './bits.tsx';
import { useDemo } from './demo/context.ts';
import { TRIALS, type Check, type Trial } from './demo/trials.ts';
import { go } from './router.ts';
import { useText } from './text.ts';

type Running = { id: Trial['id']; notes: Both[] };
/** They stay when the panel is closed, so that coming back does not lose what was seen. */
const kept: { results: Partial<Record<Trial['id'], Check[]>> } = { results: {} };

/** Ways to put the system in trouble. What it answers is counted in the events of the job, when the test ends. */
export function Bench({ onShow }: { onShow: () => void }): ReactNode {
  const demo = useDemo();
  const { lang, t, L } = useText();
  const [running, setRunning] = useState<Running | null>(null);
  const [results, setResults] = useState(kept.results);
  if (!demo) return null;

  const run = async (trial: Trial): Promise<void> => {
    if (running) return;
    setRunning({ id: trial.id, notes: [] });
    setResults((old) => ({ ...old, [trial.id]: undefined }));
    onShow();
    let checks: Check[];
    try {
      checks = await trial.run({
        demo, lang,
        note: (text) => setRunning((now) => (now ? { ...now, notes: [...now.notes.filter(({ en }) => en !== text.en), text] } : now)),
        show: (job) => go(lang, job ? { screen: 'job', id: job } : { screen: 'jobs' }),
      });
    } catch {
      checks = [{ ok: false, text: { en: 'The demo was started again before the end', es: 'La demo se volvió a empezar antes del final' } }];
    }
    kept.results = { ...kept.results, [trial.id]: checks };
    setResults(kept.results);
    setRunning(null);
  };

  return (
    <div className="bench">
      <p className="bench-lead">{L('Each test makes its own customer and puts the system in trouble. Look at the left.', 'Cada prueba crea su propio cliente y mete al sistema en problemas. Mira a la izquierda.')}</p>
      <ul>
        {TRIALS.map((trial) => {
          const now = running?.id === trial.id ? running : null;
          const checks = results[trial.id];
          return (
            <li key={trial.id} className={now ? 'now' : checks ? 'seen' : undefined}>
              <div className="trial">
                <div><h3>{trial.title[lang]}</h3><p>{trial.what[lang]}</p></div>
                {now ? <span className="running"><Dots /><span className="hidden">{t('working')}</span></span> : <Button disabled={running !== null || demo.off} onClick={() => void run(trial)} aria-label={L(`Try: ${trial.title.en}`, `Probar: ${trial.title.es}`)}>{checks ? L('Again', 'Otra vez') : L('Try', 'Probar')}</Button>}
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
