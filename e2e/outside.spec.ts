import { expect, test, type Page } from '@playwright/test';
import { card, listen, open, phone, write } from './story.ts';

/** What comes from outside the page: add-ons of the browser, closed doors, and people who leave the page open for a day. */

/** As the translators of the browsers work: each text is taken out, and another one is put in its place inside two <font>. */
const translator = (): void => {
  const own = 'data-translated';
  const work = (): void => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const all: Text[] = [];
    while (texts.nextNode()) all.push(texts.currentNode as Text);
    for (const text of all) {
      if (!text.data.trim() || text.parentElement?.hasAttribute(own)) continue;
      const [outer, inner] = [document.createElement('font'), document.createElement('font')];
      for (const font of [outer, inner]) font.setAttribute(own, '');
      inner.textContent = text.data;
      outer.append(inner);
      text.replaceWith(outer);
    }
  };
  addEventListener('DOMContentLoaded', () => {
    const watch = new MutationObserver(() => { watch.disconnect(); work(); look(); });
    const look = (): void => watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    work();
    look();
  });
};
const whole = async (page: Page): Promise<void> => {
  await write(page, 'I need 3 bedrooms painted with the ceilings. Dana Whitfield, 48 Alder Street');
  await expect(card(page)).toContainText('Send this quote for $1,680.00?');
  await card(page).getByRole('button', { name: 'Approve and send' }).click();
  await phone(page).getByRole('button', { name: 'Accept the quote' }).click();
  await phone(page).locator('.days .btn:not(:disabled)').first().click();
  await expect(phone(page)).toContainText('You’re booked, Dana');
};

test('a translator that writes over the page does not break it, and nothing is lost', async ({ page }) => {
  const problems = listen(page);
  await page.addInitScript(translator);
  await open(page);
  await whole(page);
  expect(await page.locator('font').count()).toBeGreaterThan(100);
  expect(problems).toEqual([]);
});

test('the browser is told not to translate: there are already two languages', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('translate', 'no');
});

test('a fault from inside does not blink forever: it stops, and says it in words', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { Array.prototype.map = () => { throw new Error('from inside'); }; });
  await page.locator('.langs button').nth(1).click();
  await expect(page.getByRole('alert')).toContainText('La página no pudo abrir', { timeout: 8_000 });
});

for (const [name, close] of [
  ['closed', () => { Object.defineProperty(window, 'sessionStorage', { get: () => { throw new DOMException('closed', 'SecurityError'); } }); }],
  ['full', () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }],
] as const) {
  test(`with the memory of the browser ${name}, the demo works the same`, async ({ page }) => {
    const problems = listen(page);
    await page.addInitScript(close);
    await open(page);
    await whole(page);
    expect(problems).toEqual([]);
  });
}

test('left open for a night: it goes on where the time is, without anything twice', async ({ page }) => {
  const problems = listen(page);
  await page.clock.install({ time: new Date('2027-01-12T18:00:00Z') });
  await open(page);
  await write(page, 'I need 3 bedrooms painted with the ceilings. Dana Whitfield, 48 Alder Street');
  await expect(card(page)).toContainText('Send this quote for $1,680.00?');
  await card(page).getByRole('button', { name: 'Approve and send' }).click();
  await expect(phone(page)).toContainText('Here is your quote, Dana');
  const before = await phone(page).locator('.bubble').count();
  await page.clock.fastForward('26:00:00');
  // She did not answer in a day: one reminder, and only one.
  await expect(phone(page).locator('.bubble')).toHaveCount(before + 1);
  await page.waitForTimeout(1_500);
  await expect(phone(page).locator('.bubble')).toHaveCount(before + 1);
  expect(problems).toEqual([]);
});

test('while the code arrives, everything has its place already', async ({ page }) => {
  let arrive = (): void => undefined;
  const code = new Promise<void>((resolve) => { arrive = resolve; });
  await page.route(/assets\/index-.*\.js$/, async (route) => { await code; await route.continue(); });
  await page.goto('./#es', { waitUntil: 'commit' });
  await expect(page.getByRole('status')).toHaveText('Abriendo la empresa', { useInnerText: true });
  const places = (): Promise<number[][]> => page.evaluate(() => ['.top', '.brand b', '.app', '.nav', 'main', '.tabs', '.phone'].map((place) => {
    const { left, top, width, height } = (document.querySelector(place) as Element).getBoundingClientRect();
    return [left, top, width, height].map(Math.round);
  }));
  const before = await places();
  arrive();
  await expect(page.locator('.list tbody tr').first()).toBeVisible();
  expect(await places()).toEqual(before);
});

test('when the code does not arrive, it is said in words', async ({ page }) => {
  await page.route(/assets\/index-.*\.js$/, (route) => route.abort());
  await page.goto('./#es');
  await expect(page.getByRole('alert')).toHaveText('La página no pudo abrir. Recárgala o ábrela en un navegador más nuevo.');
});
