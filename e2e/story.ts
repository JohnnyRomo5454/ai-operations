import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** What the engine of Safari says about things that it does not know or loads in its own way. The page is right without them. */
const NOT_OURS = [/^Viewport argument key "interactive-widget" not recognized/, /\.woff2 was preloaded using link preload but not used/];

/** Anything that the page complains about is a failure, even when nobody sees it. */
export function listen(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if ((message.type() === 'error' || message.type() === 'warning') && !NOT_OURS.some((known) => known.test(message.text()))) problems.push(message.text()); });
  return problems;
}

export const open = async (page: Page, hash = '#en', query = ''): Promise<void> => {
  await page.goto(`./${query}${hash}`);
  // The empty places are seen from the beginning. The languages come with the code.
  await expect(page.locator('.langs')).toBeVisible();
};
/** The phone of the customer. */
export const phone = (page: Page) => page.locator('.phone');
export const write = async (page: Page, text: string): Promise<void> => {
  const field = phone(page).getByRole('textbox');
  await field.fill(text);
  await field.press('Enter');
};
/** The owner, in the screen of the company. */
export const card = (page: Page) => page.locator('.decision');

/** What would stop somebody who does not see well, or does not use a mouse. */
export async function barriers(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(' ')} ${nodes[0]?.failureSummary ?? ''}`);
}

/** Two texts that are beside each other with no air between them: one of them does not fit in its place. */
export const touching = (page: Page): Promise<string[]> => page.evaluate(() => {
  const AIR = 5;
  const bad: string[] = [];
  const range = document.createRange();
  const children = (element: Element): Element[] => [...element.children].flatMap((child) => (getComputedStyle(child).display === 'contents' ? children(child) : [child]));
  /** Where the words of an element are, without what its movers hide. */
  const words = (element: Element, room: Element): DOMRect[] => {
    const found: DOMRect[] = [];
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode;
      if (!text.textContent?.trim() || text.parentElement?.closest('.hidden, .skip')) continue;
      let [left, top, right, bottom] = [-Infinity, -Infinity, Infinity, Infinity];
      for (let up = text.parentElement; up && up !== room; up = up.parentElement) {
        if (getComputedStyle(up).overflow === 'visible') continue;
        const box = up.getBoundingClientRect();
        [left, top, right, bottom] = [Math.max(left, box.left), Math.max(top, box.top), Math.min(right, box.right), Math.min(bottom, box.bottom)];
      }
      range.selectNodeContents(text);
      for (const box of range.getClientRects()) {
        const seen = new DOMRect(Math.max(box.left, left), Math.max(box.top, top), Math.min(box.right, right) - Math.max(box.left, left), Math.min(box.bottom, bottom) - Math.max(box.top, top));
        if (seen.width > 1 && seen.height > 1) found.push(seen);
      }
    }
    return found;
  };
  for (const room of document.querySelectorAll<HTMLElement>('#app *')) {
    if (!/flex|grid|table-row/.test(getComputedStyle(room).display) || room.getBoundingClientRect().width === 0) continue;
    // What stays put while the rest goes by under it is over other texts on purpose.
    const parts = children(room).filter((child) => /static|relative/.test(getComputedStyle(child).position)).map((child) => ({ child, boxes: words(child, room) }));
    for (const [index, { child, boxes }] of parts.entries()) {
      for (const other of parts.slice(index + 1)) {
        const near = boxes.some((a) => other.boxes.some((b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.4 * Math.min(a.height, b.height) && Math.max(a.left, b.left) - Math.min(a.right, b.right) < AIR));
        if (near) bad.push(`"${child.textContent?.trim().slice(0, 40)}" touches "${other.child.textContent?.trim().slice(0, 40)}"`);
      }
    }
  }
  return bad.slice(0, 5);
});

/** Something that goes out of the screen, or a text that does not fit in its place. */
export const outside = (page: Page): Promise<string[]> => page.evaluate(() => {
  const bad: string[] = [];
  const range = document.createRange();
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`the page is ${document.documentElement.scrollWidth} wide`);
  for (const element of document.querySelectorAll<HTMLElement>('#app *')) {
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0 || element.closest('.hidden, .skip, svg')) continue;
    let mover: Element | null = element.parentElement;
    while (mover && !/auto|scroll/.test(getComputedStyle(mover).overflowX)) mover = mover.parentElement;
    if (!mover && (box.right > innerWidth + 1 || box.left < -1)) bad.push(`${element.className || element.tagName}: ${element.textContent?.slice(0, 40)}`);
    const style = getComputedStyle(element);
    if (style.display === 'inline' || style.textOverflow === 'ellipsis') continue;
    const [left, right] = [box.left + parseFloat(style.paddingLeft), box.right - parseFloat(style.paddingRight)];
    for (const text of element.childNodes) {
      if (text.nodeType !== Node.TEXT_NODE || !text.textContent?.trim()) continue;
      range.selectNodeContents(text);
      if ([...range.getClientRects()].some((words) => words.right > right + 1.5 || words.left < left - 1.5)) bad.push(`does not fit: ${text.textContent.trim().slice(0, 40)}`);
    }
  }
  return bad.slice(0, 5);
});
