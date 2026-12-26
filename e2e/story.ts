import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Anything that the page complains about is a failure, even when nobody sees it. */
export function listen(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text()); });
  return problems;
}

export const open = async (page: Page, hash = '#en', query = ''): Promise<void> => {
  await page.goto(`./${query}${hash}`);
  await expect(page.getByRole('main')).toBeVisible();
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

/** Something that goes out of the screen, or a text that does not fit in its place. */
export const outside = (page: Page): Promise<string[]> => page.evaluate(() => {
  const bad: string[] = [];
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`the page is ${document.documentElement.scrollWidth} wide`);
  for (const element of document.querySelectorAll<HTMLElement>('#app *')) {
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0 || element.closest('.hidden, .skip, svg')) continue;
    let mover: Element | null = element.parentElement;
    while (mover && !/auto|scroll/.test(getComputedStyle(mover).overflowX)) mover = mover.parentElement;
    if (!mover && (box.right > innerWidth + 1 || box.left < -1)) bad.push(`${element.className || element.tagName}: ${element.textContent?.slice(0, 40)}`);
    if (element.children.length === 0 && element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).overflow !== 'visible' && !element.matches('input, textarea') && getComputedStyle(element).textOverflow !== 'ellipsis') bad.push(`cut: ${element.textContent?.slice(0, 40)}`);
  }
  return bad.slice(0, 5);
});
