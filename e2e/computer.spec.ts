import { expect, test } from '@playwright/test';
import { card, listen, open, phone, write } from './story.ts';

test('a whole job: from the first message to the payment', { tag: '@anywhere' }, async ({ page }) => {
  const problems = listen(page);
  await open(page);
  await phone(page).getByRole('button', { name: 'Hi! I need three bedrooms painted' }).click();
  // The job opens by itself, and what the agents do is seen while they do it.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/New customer/);
  await expect(page.locator('.deeds')).toContainText('Front desk read the message');
  await phone(page).getByRole('button', { name: 'Yes, the ceilings too' }).click();
  await phone(page).getByRole('button', { name: 'Dana Whitfield, 48 Alder Street' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dana Whitfield');
  await expect(card(page)).toContainText('Send this quote for $1,680.00?');
  await expect(phone(page)).not.toContainText('Here is your quote');
  await card(page).getByRole('button', { name: 'Approve and send' }).click();
  await expect(phone(page)).toContainText('Here is your quote, Dana');
  await phone(page).getByRole('button', { name: 'Accept the quote' }).click();
  await phone(page).locator('.days .btn:not(:disabled)').nth(1).click();
  await expect(phone(page)).toContainText('You’re booked, Dana');
  const skip = page.getByRole('button', { name: 'Skip ahead' });
  await expect(async () => {
    await skip.click({ timeout: 2_000 });
    await expect(card(page)).toContainText('Is the work done?', { timeout: 1_500 });
  }).toPass();
  await card(page).getByRole('button', { name: 'Yes, send the invoice' }).click();
  await phone(page).getByRole('button', { name: 'Pay $1,680.00' }).click();
  await expect(phone(page)).toContainText('We got your payment of $1,680.00');
  await expect(page.locator('.closed-note')).toHaveText('Paid');
  await expect(page.locator('.whole')).toContainText('You decided twice');
  await expect(page.locator('.whole a')).toHaveAttribute('href', /^https:\/\/wa\.me\//);
  expect(await page.evaluate(() => [...document.fonts].map(({ status }) => status)), 'the letter of the page').toEqual(['loaded']);
  expect(problems).toEqual([]);
});

test('reloading the page loses nothing, and repeats nothing', async ({ page }) => {
  await open(page);
  await write(page, 'One door, please. Leo Grant, 12 Birch Avenue');
  // In the middle of the work, on purpose.
  await page.waitForTimeout(1_200);
  await page.reload();
  await expect(phone(page)).toContainText('$85.00 before tax');
  await expect(phone(page).locator('.bubble')).toHaveCount(2);
  await page.reload();
  await expect(phone(page).locator('.bubble')).toHaveCount(2);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Leo Grant');
});

test('only with the keyboard', async ({ page }) => {
  await open(page, '#en/needs');
  await expect(page.locator('.queue > li').first()).toBeVisible();
  const before = await page.locator('.queue > li').count();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  // The quote of Marcus: approve it without touching the mouse.
  for (let i = 0; i < 30 && !(await page.evaluate(() => document.activeElement?.textContent === 'Approve and send')); i++) await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveText('Approve and send');
  await page.keyboard.press('Enter');
  await expect(page.locator('.queue > li')).toHaveCount(before - 1);
  // The button is gone, and the focus is not lost with it.
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN');
});

test('what the owner changes is what counts', async ({ page }) => {
  await open(page, '#en/agents');
  const limit = page.getByLabel('Sends quotes up to');
  await limit.fill('2,000');
  await limit.press('Enter');
  await write(page, 'Three bedrooms with ceilings. Dana Whitfield, 48 Alder Street');
  await expect(phone(page)).toContainText('$1,680.00 before tax');
  await expect(page.locator('.deeds').last()).toContainText('It’s within your $2,000 limit.');
  await limit.isVisible();
  await open(page, '#en/agents');
  await expect(page.getByLabel('Sends quotes up to')).toHaveValue('2,000');
  await page.getByLabel('Sends quotes up to').fill('a lot');
  await page.getByLabel('Sends quotes up to').press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Between' })).toBeVisible();
});

test('an answer that the owner writes is used the next time', async ({ page }) => {
  await open(page, '#en/needs');
  const tom = page.locator('.queue > li', { hasText: 'Tom Becker' });
  await tom.getByLabel('Your answer').fill('Yes, there are photos on larkmere.test');
  await tom.getByRole('button', { name: 'Send the answer' }).click();
  await expect(tom).toHaveCount(0);
  await write(page, 'Do you have photos of other jobs?');
  await expect(phone(page)).toContainText('Yes, there are photos on larkmere.test');
  await page.goto('./#en/agents');
  await page.getByText('What it can answer').click();
  await expect(page.locator('.learned')).toHaveCount(1);
});

test('a paused agent does nothing, and goes on when it is started again', async ({ page }) => {
  await open(page, '#en/agents');
  await page.getByRole('switch', { name: 'Sales works' }).click();
  await write(page, 'One door, please. Leo Grant, 12 Birch Avenue');
  await expect(page.locator('.coming')).toContainText('Sales is paused');
  await page.goto('./#en/agents');
  await page.getByRole('switch', { name: 'Sales works' }).click();
  await expect(phone(page)).toContainText('$85.00 before tax');
});

test('a service that is cut from its screen, and is back', async ({ page }) => {
  await open(page, '#en/connections');
  const calendar = page.getByRole('row', { name: /Calendar/ });
  await calendar.getByRole('button', { name: 'Cut it off' }).click();
  await expect(calendar).toContainText('Cut off');
  await write(page, 'One door, please. Leo Grant, 12 Birch Avenue');
  await phone(page).getByRole('button', { name: 'Accept the quote' }).click();
  await expect(phone(page)).toContainText('Our calendar isn’t answering right now', { timeout: 25_000 });
  await page.goto('./#en/connections');
  await calendar.getByRole('button', { name: 'Bring it back' }).click();
  await expect(phone(page)).toContainText('Which day works for you?');
});

test('the tests of the panel, seen from the screen', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Put it to the test' }).click();
  for (const name of ['Try: A power cut in the middle of a step', 'Try: Someone tries to trick the AI', 'Try: The same message arrives twice']) {
    const row = page.locator('.bench > ul > li', { has: page.getByRole('button', { name }) });
    await row.getByRole('button').click();
    await expect(row.locator('.checks li').first()).toBeVisible({ timeout: 25_000 });
    await expect(row.locator('.checks li.bad')).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Start the demo again' }).click();
  await expect(page.locator('.checks')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'All 15' })).toBeVisible();
});

test('taking over: the agents are quiet until the job is given back', async ({ page }) => {
  await open(page);
  await write(page, 'Hi, I need 2 doors painted');
  await expect(phone(page).locator('.bubble:not(.mine):not(.typing)')).toHaveCount(1);
  await page.getByRole('button', { name: 'Take over' }).click();
  await write(page, 'Are you there?');
  await page.waitForTimeout(2_500);
  await expect(phone(page).locator('.bubble:not(.mine):not(.typing)')).toHaveCount(1);
  await page.getByLabel('Write to the customer').fill('Yes, this is Nora. I can help you.');
  await page.getByLabel('Write to the customer').press('Enter');
  await expect(phone(page)).toContainText('Yes, this is Nora.');
  await page.getByRole('button', { name: 'Hand back to the agents' }).click();
  await write(page, 'Leo Grant, 12 Birch Avenue');
  await expect(phone(page)).toContainText('$170.00 before tax');
});

test('the log: it filters, it searches, and it can be taken away', async ({ page }) => {
  await open(page, '#en/log');
  await page.getByRole('button', { name: 'Billing' }).click();
  await expect(page.locator('.events tbody tr').first()).toBeVisible();
  for (const who of await page.locator('.events .by').allTextContents()) expect(who).toBe('Billing');
  await page.getByRole('searchbox').fill('victor invoice');
  await expect(page.locator('.events tbody tr').first()).toContainText('Victor Lang');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as CSV' }).click()]);
  expect(file.suggestedFilename()).toBe('operations-log.csv');
});

test('the back button of the browser goes back, and a job that does not exist says so', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'Marcus Hale' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Marcus Hale');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jobs');
  await page.goto('./#es/job/J-9999');
  await expect(page.getByRole('heading', { level: 1, name: 'Este trabajo no está aquí' })).toBeVisible();
  await page.getByRole('button', { name: 'Ver todos los trabajos' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trabajos');
});

test('with "?work" there is no way to write to me, as the freelance sites ask', async ({ page }) => {
  await open(page, '#en', '?work');
  await expect(page.getByRole('link', { name: 'Demo by Johnny Romo' })).toHaveAttribute('href', '../?work#en');
  expect(await page.content()).not.toContain('wa.me');
});
