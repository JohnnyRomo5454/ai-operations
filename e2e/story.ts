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
