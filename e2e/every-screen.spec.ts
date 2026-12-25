import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { listen, open } from './story.ts';

const SCREENS = ['', '/needs', '/agents', '/connections', '/log', '/job/J-1001', '/job/J-1012', '/job/nothing'];

/** Something that goes out of the screen, or a text that does not fit in its place. */
const outside = (page: Page): Promise<string[]> => page.evaluate(() => {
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

for (const lang of ['en', 'es'] as const) {
  for (const screen of SCREENS) {
    test(`${lang}${screen || '/jobs'}: anybody can use it, and nothing goes out of its place`, async ({ page }, info) => {
      const problems = listen(page);
      await open(page, `#${lang}${screen}`);
      await page.waitForTimeout(400);
      const { violations } = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(' ')} ${nodes[0]?.failureSummary ?? ''}`)).toEqual([]);
      const sizes = info.project.name === 'phone' ? [[320, 568], [360, 740], [390, 844], [430, 932], [844, 390]] : [[768, 1024], [1024, 768], [1140, 800], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];
      for (const [width = 0, height = 0] of sizes) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(60);
        expect(await outside(page), `${width} x ${height}`).toEqual([]);
      }
      expect(problems).toEqual([]);
    });
  }

  test(`${lang}: the phone and the tests, for anybody`, async ({ page }, info) => {
    await open(page, `#${lang}`);
    if (info.project.name === 'phone') await page.locator('.sides button').nth(1).click();
    for (const tab of [0, 1]) {
      await page.locator('.tabs button').nth(tab).click();
      const { violations } = await new AxeBuilder({ page: page as never }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(' ')}`)).toEqual([]);
      expect(await outside(page)).toEqual([]);
    }
  });
}
