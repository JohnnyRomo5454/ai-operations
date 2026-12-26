import { execFileSync } from 'node:child_process';
import { copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gateway, machine, PASSWORD, type Gateway, type Machine } from '../apps/server/test/machine.ts';
import { barriers, listen, outside, touching } from './story.ts';

/* The real server, in its own process, and a browser in front of it. Each test has its own company. */

type Company = { phone: Gateway; server: Machine };
const office = test.extend<{ company: Company }>({
  company: async ({ browserName: _browser }, use) => {
    const phone = await gateway();
    const server = await machine({ messages: phone.url, screens: join(import.meta.dirname, '../apps/web/dist-office') });
    await server.on();
    await use({ phone, server });
    server.stop();
    phone.stop();
  },
});

const DANA = '+15550142';
const enter = async (page: Page, { server }: Company, hash = '#en'): Promise<void> => {
  await page.goto(`${server.base}/${hash}`);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeVisible();
};
const link = ({ phone }: Company, of = DANA): string => /http\S+\/c\/\S+/.exec(phone.phones.get(of)?.findLast((text) => text.includes('/c/')) ?? '')?.[0] ?? 'about:blank';

office('the door: a wrong password, the right one, and leaving', async ({ page, company }) => {
  await page.goto(`${company.server.base}/#en`);
  await expect(page.getByLabel('Password')).toBeFocused();
  await page.keyboard.type('let me in please');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('That is not the password');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Enter' }).click();
  await expect(page.getByRole('heading', { name: 'No jobs yet' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No jobs yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect((await page.request.get(`${company.server.base}/api/company`)).status()).toBe(401);
});

office('a whole job: the owner in one window, the customer in their phone, and nobody reloads', { tag: '@anywhere' }, async ({ page, browser, company }) => {
  const { server, phone } = company;
  await enter(page, company);
  const problems = listen(page);
  await server.hears(DANA, 'Hi! Can you paint 3 bedrooms, ceilings too?', 'a');
  await expect(page.getByRole('link', { name: 'New customer 0142' })).toBeVisible();
  await server.hears(DANA, 'Dana Whitfield, 48 Alder Street', 'b');
  await page.getByRole('link', { name: 'Dana Whitfield' }).click();
  await expect(page.locator('.decision')).toContainText('Send this quote for $1,680.00?');
  await page.getByRole('button', { name: 'Approve and send' }).click();
  await expect.poll(() => link(company)).toContain('/c/');

  const pocket = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const theirs = await pocket.newPage();
  await theirs.goto(link(company));
  await expect(theirs.getByRole('row', { name: /Total/ })).toContainText('$1,680.00');
  expect(await barriers(theirs)).toEqual([]);
  expect(await outside(theirs)).toEqual([]);
  await theirs.getByRole('button', { name: 'Accept the quote' }).click();
  await expect(theirs.getByRole('heading')).toHaveText('Which day works for you?');
  const days = theirs.getByRole('button');
  await expect(days).toHaveCount(3);
  const chosen = (await days.nth(1).textContent()) ?? '';
  await days.nth(1).click();
  await expect(theirs.getByRole('heading')).toHaveText(chosen);
  await expect(theirs.getByText('Booked')).toBeVisible();
  // The owner sees it without touching anything.
  await expect(page.locator('.deeds').last()).toContainText('Scheduling booked');
  expect(phone.asked.length).toBe(new Set(phone.asked).size);
  // Going back in the browser of the customer and accepting again does nothing.
  await theirs.goBack();
  await theirs.reload();
  await expect(theirs.getByRole('heading')).toHaveText(chosen);
  await pocket.close();
  expect(problems).toEqual([]);
});

office('the server falls in the middle of the day: the screen says it, and continues by itself', async ({ page, company }) => {
  const { server } = company;
  await enter(page, company);
  await server.hears(DANA, 'Can you paint 2 bedrooms? No ceilings.', 'a');
  await expect(page.getByRole('link', { name: 'New customer 0142' })).toBeVisible();
  await server.cut();
  await expect(page.getByRole('alert')).toContainText('No connection with the server');
  // What was there can still be read.
  await page.getByRole('link', { name: 'New customer 0142' }).click();
  await expect(page.getByText('Can you paint 2 bedrooms? No ceilings.')).toBeVisible();
  await server.on();
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 20_000 });
  await server.hears(DANA, 'Dana Whitfield, 48 Alder Street', 'b');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dana Whitfield');
  await expect(page.locator('.job-value')).toContainText('$840.00');
});

office('the server goes back to an old copy: the window does not go on showing what no longer exists', async ({ page, company }) => {
  const { server } = company;
  const file = join(server.data, 'operations.db');
  await enter(page, company);
  await server.hears(DANA, 'Can you paint 2 bedrooms? No ceilings.', 'a');
  await page.getByRole('link', { name: 'New customer 0142' }).click();
  await expect(page.locator('.deeds')).toContainText('Front desk read the message');
  await page.waitForTimeout(500);
  expect(await server.leave()).toBe(0);
  copyFileSync(file, `${file}.kept`);
  await server.on();
  await server.hears(DANA, 'Dana Whitfield, 48 Alder Street', 'b');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dana Whitfield', { timeout: 20_000 });
  await server.cut();
  for (const end of ['', '-wal', '-shm']) rmSync(`${file}${end}`, { force: true });
  copyFileSync(`${file}.kept`, file);
  await server.on();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New customer 0142', { timeout: 20_000 });
  await expect(page.getByText('Dana Whitfield')).toHaveCount(0);
});

office('two windows at once: what one decides is seen in the other, and is decided once', async ({ page, context, company }) => {
  await enter(page, company);
  await company.server.hears(DANA, 'Can you paint 3 bedrooms, ceilings too? Dana Whitfield, 48 Alder Street', 'a');
  await page.goto(`${company.server.base}/#en/needs`);
  const other = await context.newPage();
  await other.goto(`${company.server.base}/#en/needs`);
  for (const one of [page, other]) await expect(one.getByRole('button', { name: 'Approve and send' })).toBeVisible();
  await Promise.all([page, other].map((one) => one.getByRole('button', { name: 'Approve and send' }).click({ timeout: 5_000 }).catch(() => undefined)));
  for (const one of [page, other]) await expect(one.getByText('Nothing needs you')).toBeVisible();
  await expect.poll(() => company.phone.phones.get(DANA)?.filter((text) => text.includes('/c/')).length).toBe(1);
});

office('with months of work: a job that ended long ago is found, and its link opens', async ({ page, company }) => {
  const { server } = company;
  expect(await server.leave()).toBe(0);
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', join(import.meta.dirname, '../tools/year.ts'), server.data, '60', '150']);
  await server.on();
  await enter(page, company);
  await page.getByRole('searchbox').fill('J-1002');
  await expect(page.getByRole('heading', { name: 'No job here' })).toBeVisible();
  await page.getByRole('button', { name: /ended more than 30 days ago/ }).click();
  await expect(page.getByRole('status')).toHaveText('1 of the older ones, now in the list');
  await expect(page.locator('.list tbody tr')).toHaveCount(1);
  await page.locator('.list tbody a').click();
  await expect(page.locator('.phases')).toBeVisible();
  const name = await page.getByRole('heading', { level: 1 }).textContent();
  // The same link in a window that has not looked for it.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name ?? '');
  await page.goto(`${server.base}/#es/job/J-9999`);
  await expect(page.getByRole('heading', { name: 'Este trabajo no está aquí' })).toBeVisible();
});

office('every screen of the server, on a computer and on a phone', async ({ page, company }) => {
  await enter(page, company);
  await company.server.hears(DANA, 'Can you paint 3 bedrooms, ceilings too? Dana Whitfield, 48 Alder Street', 'a');
  await company.server.hears('+15550143', 'Do you paint metal roofs?', 'b');
  await expect(page.getByRole('link', { name: 'Dana Whitfield' })).toBeVisible();
  for (const [width, height] of [[1440, 900], [390, 844], [320, 568], [600, 960], [640, 360], [721, 900], [844, 390], [1140, 800], [2560, 1440]] as const) {
    await page.setViewportSize({ width, height });
    for (const hash of ['#en', '#es/needs', '#es/agents', '#en/connections', '#es/log', '#es/job/J-1001']) {
      await page.goto(`${company.server.base}/${hash}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(400);
      expect(await outside(page), `${hash} ${width}`).toEqual([]);
      expect(await touching(page), `${hash} ${width}`).toEqual([]);
      if (width === 1440 || width === 390) expect(await barriers(page), `${hash} ${width}`).toEqual([]);
    }
  }
});
