import { useId, useState, type FormEvent, type ReactNode } from 'react';
import type { Lang } from '@operations/engine';
import { Button } from '../bits.tsx';
import { Office } from './office.ts';

/** The door of the owner. */
export function Enter({ lang, onEnter }: { lang: Lang; onEnter: () => void }): ReactNode {
  const L = (en: string, es: string): string => (lang === 'en' ? en : es);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useId();
  const enter = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const result = await Office.enter(password).catch(() => 'off' as const);
    setBusy(false);
    if (result === 'ok') return onEnter();
    setProblem(result === 'wrong' ? L('That is not the password', 'Esa no es la contraseña') : result === 'wait' ? L('Too many tries. Wait fifteen minutes', 'Demasiados intentos. Espera quince minutos') : L('The server does not answer', 'El servidor no responde'));
  };
  return (
    <main className="enter">
      <form onSubmit={(event) => void enter(event)}>
        <h1>{L('AI operations center', 'Centro de operaciones con IA')}</h1>
        <label className="field" htmlFor={id}>{L('Password', 'Contraseña')}</label>
        <input id={id} type="password" autoFocus autoComplete="current-password" value={password} aria-invalid={problem ? true : undefined} aria-describedby={`${id}-problem`} onChange={(event) => { setPassword(event.target.value); setProblem(''); }} />
        <p className="error" role="alert" id={`${id}-problem`}>{problem}</p>
        <Button kind="main" type="submit" disabled={busy || !password}>{L('Enter', 'Entrar')}</Button>
      </form>
    </main>
  );
}
