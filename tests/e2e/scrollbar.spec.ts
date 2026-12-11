import { expect, test } from '@playwright/test';

// A desktop browser window 900px wide or less, with always-shown scrollbars, gets the phone
// menu. Hiding the page's scrollbar while the menu is open must not widen the page under it.
// Headless Chromium hides scrollbars unless told not to, so this file keeps them, and a styled
// scrollbar takes up room even where the system draws overlay scrollbars (macOS).
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('opening the menu in a narrow laptop window does not shift the page sideways', async ({ page, isMobile, browserName }) => {
  test.skip(isMobile, 'phones draw overlay scrollbars');
  test.skip(browserName === 'webkit', 'WebKit on macOS keeps overlay scrollbars, styled or not');
  await page.setViewportSize({ width: 880, height: 800 });
  await page.goto('/');
  await page.addStyleTag({ content: '::-webkit-scrollbar { width: 15px; background: #333; }' });
  expect(await page.evaluate(() => document.documentElement.clientWidth), 'the scrollbar takes up room').toBeLessThan(880);
  // Where the menu button and the page's first column sit.
  const xs = () =>
    page.evaluate(() => ['.bar-burger', 'main .wrap'].map((sel) => document.querySelector(sel)!.getBoundingClientRect().x));
  const before = await xs();
  await page.locator('.bar-burger').click();
  await expect(page.locator('#menu')).toBeVisible();
  expect(await xs()).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeHidden();
  expect(await xs()).toEqual(before);
});
