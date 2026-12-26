import { expect, test } from '@playwright/test';
import { barriers, listen, open, outside, touching } from './story.ts';

const SCREENS = ['', '/needs', '/agents', '/connections', '/log', '/job/J-1001', '/job/J-1012', '/job/nothing'];

for (const lang of ['en', 'es'] as const) {
  for (const screen of SCREENS) {
    test(`${lang}${screen || '/jobs'}: anybody can use it, and nothing goes out of its place`, async ({ page }, info) => {
      const problems = listen(page);
      await open(page, `#${lang}${screen}`);
      await page.waitForTimeout(400);
      expect(await barriers(page)).toEqual([]);
      const sizes = info.project.name === 'phone' ? [[320, 568], [360, 740], [390, 844], [430, 932], [600, 960], [640, 360], [844, 390]] : [[721, 900], [768, 1024], [1024, 768], [1140, 800], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];
      for (const [width = 0, height = 0] of sizes) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(60);
        expect(await outside(page), `${width} x ${height}`).toEqual([]);
        expect(await touching(page), `${width} x ${height}`).toEqual([]);
      }
      expect(problems).toEqual([]);
    });
  }

  test(`${lang}: the phone and the tests, for anybody`, async ({ page }, info) => {
    await open(page, `#${lang}`);
    if (info.project.name === 'phone') await page.locator('.sides button').nth(1).click();
    for (const tab of [0, 1]) {
      await page.locator('.tabs button').nth(tab).click();
      expect(await barriers(page)).toEqual([]);
      expect(await outside(page)).toEqual([]);
      expect(await touching(page)).toEqual([]);
    }
  });
}
