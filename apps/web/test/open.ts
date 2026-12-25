import { vi } from 'vitest';
import type { Demo } from '../src/demo/demo.ts';

/** What the demo needs of a browser: a place to save, and somebody who says that the page closes. */
export function browser(): { saved: Map<string, string>; leave: () => void } {
  const saved = new Map<string, string>();
  const leaving = new Set<() => void>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value), removeItem: (key: string) => void saved.delete(key) });
  vi.stubGlobal('addEventListener', (name: string, listener: () => void) => { if (name === 'pagehide') leaving.add(listener); });
  return { saved, leave: () => { for (const listener of leaving) listener(); leaving.clear(); } };
}

/** Lets the time of the page go by until something is true. The clock is false, so an hour takes a moment. */
export async function until(true_: () => boolean, seconds = 120): Promise<void> {
  for (let gone = 0; gone < seconds * 10; gone++) {
    if (true_()) return;
    await vi.advanceTimersByTimeAsync(100);
  }
  throw new Error('It never happened');
}

export const customer = async (demo: Demo, text: string, tap?: Parameters<Demo['say']>[1]['tap']): Promise<void> => {
  void demo.say(text, { lang: 'en', tap });
  await vi.advanceTimersByTimeAsync(20);
  await until(() => (demo.jobOf()?.unread.length ?? 1) === 0 && demo.busy.size === 0);
};
