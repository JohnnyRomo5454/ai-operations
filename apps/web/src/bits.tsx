import { useEffect, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { clock } from '@operations/assistant';
import type { Ms } from '@operations/engine';
import { useDesk } from './desk.ts';
import { since } from './tell.ts';
import { useText } from './text.ts';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'plain' | 'quiet' };
export function Button({ kind = 'plain', className = '', ...rest }: ButtonProps): ReactNode {
  return <button type="button" className={`btn ${kind} ${className}`} {...rest} />;
}

/** Small drawings, all on the same grid and with the same line. */
const PATHS: Record<string, string> = {
  check: 'M4 9.6l3.4 3.4L14 5.6',
  hand: 'M9 4.4v5.4M9 13.4v.1',
  cross: 'M5 5l8 8M13 5l-8 8',
  dot: 'M9 9v.01',
  back: 'M10.500 4L5.500 9l5 5M6 9h8',
  send: 'M3.500 9h11M9.500 4l5 5-5 5',
  next: 'M4 4.500L9 9l-5 4.500zM10 4.500L15 9l-5 4.500z',
  search: 'M8 3.500a4.500 4.500 0 100 9 4.500 4.500 0 000-9M11.300 11.300l3.200 3.200',
  repeat: 'M4 8a5 5 0 018.800-2.200L14 7M14 3.500V7h-3.500M14 10a5 5 0 01-8.800 2.200L4 11M4 14.500V11h3.500',
};
export function Icon({ name }: { name: keyof typeof PATHS }): ReactNode {
  return <svg className={`icon i-${name}`} viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;
}

/** Draws again from time to time, for what says how long ago something was. */
export function useTick(every = 20_000): void {
  const [, set] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => set((n) => n + 1), every);
    return () => clearInterval(timer);
  }, [every]);
}

export function Since({ at }: { at: Ms }): ReactNode {
  const desk = useDesk();
  const { lang } = useText();
  useTick();
  return <time dateTime={new Date(at).toISOString()}>{since(at, desk.now(), desk.zone, lang)}</time>;
}
export function Hour({ at }: { at: Ms }): ReactNode {
  const desk = useDesk();
  const { lang } = useText();
  return <time dateTime={new Date(at).toISOString()}>{clock(at, desk.zone, lang)}</time>;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }): ReactNode {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}><i /></button>;
}

/** Nothing to show, and what can be done about it. `whole` is when it is all that the screen has. */
export function Empty({ title, whole = false, children }: { title: string; whole?: boolean; children?: ReactNode }): ReactNode {
  return <div className="empty">{whole ? <h1>{title}</h1> : <h2>{title}</h2>}{children}</div>;
}

const NARROW = '(max-width: 71.1875em)';
const onNarrow = (listener: () => void): (() => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
/** The window has room for one side at a time. The same measure is in the style. */
export const useNarrow = (): boolean => useSyncExternalStore(onNarrow, () => matchMedia(NARROW).matches);

/** Three points that say that somebody is at work. */
export const Dots = (): ReactNode => <span className="dots" aria-hidden="true"><i /><i /><i /></span>;
