import { expect, test } from '@playwright/test';
import { listen, open, outside, touching } from './story.ts';

/** Who sees less asks the browser for bigger letters, and not for every page to be bigger: the page has to listen. */
test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=20'] }, viewport: { width: 1440, height: 900 } });

for (const lang of ['en', 'es'] as const) {
  test(`${lang}: with the letters of the browser a quarter bigger, everything still has its place`, async ({ page }) => {
    const problems = listen(page);
    for (const screen of ['', '/needs', '/agents', '/connections', '/log', '/job/J-1001', '/job/J-1012']) {
      await page.goto('about:blank');
      await open(page, `#${lang}${screen}`);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');
      for (const [width = 0, height = 0] of [[360, 740], [390, 844], [768, 1024], [1280, 720], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(60);
        expect(await outside(page), `${screen} ${width}`).toEqual([]);
        expect(await touching(page), `${screen} ${width}`).toEqual([]);
      }
    }
    expect(problems).toEqual([]);
  });
}
