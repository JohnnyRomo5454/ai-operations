import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/** What breaks this soon after being drawn is broken from inside: drawing it again would not help. */
const SOON = 100;
const TIMES = 6;

/**
 * Draws the page, and draws it again when it breaks. Translators and other add-ons of the browser change the page from outside,
 * and then React does not find things where it left them, and takes everything away.
 * Nothing is lost: the work lives in the engine, and not in the screen.
 */
export function draw(place: HTMLElement): (shown: ReactNode) => void {
  let here = place;
  let last: ReactNode = null;
  let drawn = 0;
  let inARow = 0;

  const again = (error: unknown): void => {
    const old = root;
    inARow = performance.now() - drawn < SOON ? inARow + 1 : 0;
    // React is still in the middle of what broke. The new screen waits for it to end, and begins in a clean place.
    setTimeout(() => {
      try {
        old.unmount();
      } catch {
        // It was already broken.
      }
      const clean = here.cloneNode(false) as HTMLElement;
      here.replaceWith(clean);
      here = clean;
      // With nothing in the page, whoever hears this error says it in words: see `start.js`.
      if (inARow >= TIMES) return reportError(error);
      root = open();
      show();
    }, inARow * inARow * 20);
  };
  const open = (): Root => createRoot(here, { onUncaughtError: again });
  const show = (): void => {
    drawn = performance.now();
    root.render(last);
  };
  let root = open();

  return (shown) => {
    last = shown;
    show();
  };
}
