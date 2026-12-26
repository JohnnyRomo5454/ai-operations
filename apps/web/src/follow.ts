import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** This near to the end, a person is reading the end. */
const NEAR = 160;

/**
 * Keeps a list on its last line: when something arrives, and when its room changes because it was hidden,
 * because something came up under it or because the window is another.
 * Who went up to read is left there, and `far` says that there is more below. With `always`, what arrives is always shown.
 */
export function useFollow(box: RefObject<HTMLElement | null>, mark: string, { inner, always = false }: { inner?: string; always?: boolean } = {}): { far: boolean; toEnd: () => void } {
  const near = useRef(true);
  const drawn = useRef(false);
  const [far, setFar] = useState(false);
  const parts = (): HTMLElement[] => [inner ? box.current?.querySelector<HTMLElement>(inner) : null, box.current].filter((part): part is HTMLElement => part instanceof HTMLElement);
  /** With room, only the part inside moves. In a small panel, everything does. */
  const mover = (): HTMLElement | undefined => parts().find((part) => getComputedStyle(part).overflowY === 'auto');
  const toEnd = (): void => {
    const element = mover();
    if (!element) return;
    near.current = true;
    element.scrollTo({ top: element.scrollHeight, behavior: !drawn.current || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    // Without any size it is hidden: when it comes back it has to be at its end, and not on its way.
    drawn.current = element.clientHeight > 0;
  };

  useEffect(() => {
    let before = 0;
    const moved = (): void => {
      const element = mover();
      if (!element?.clientHeight) return;
      const { scrollTop, scrollHeight, clientHeight } = element;
      if (scrollHeight - scrollTop - clientHeight < NEAR) {
        near.current = true;
        setFar(false);
      } else if (scrollTop < before) near.current = false; // Only a person goes up.
      before = scrollTop;
    };
    const room = new ResizeObserver(() => {
      if (near.current) toEnd();
      drawn.current = (mover()?.clientHeight ?? 0) > 0;
    });
    const all = parts();
    for (const part of all) {
      part.addEventListener('scroll', moved, { passive: true });
      room.observe(part);
    }
    return () => {
      room.disconnect();
      for (const part of all) part.removeEventListener('scroll', moved);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it only reads the box, that is always the same
  }, [box]);

  useLayoutEffect(() => {
    if (near.current || always) toEnd();
    else setFar(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it moves when there is something new, and only then
  }, [mark]);
  return { far, toEnd };
}
