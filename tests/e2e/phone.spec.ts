import { expect, test } from '@playwright/test';

test.describe('phones', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'phone layout (below 900px)');
  });

  test('no horizontal scroll at phone width', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
    expect(widths.client).toBeLessThanOrEqual(390);
  });

  test('the shots page has no horizontal scroll', async ({ page }) => {
    await page.goto('/shots/');
    await page.evaluate(() => document.fonts.ready);
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
    expect(widths.client).toBeLessThanOrEqual(390);
  });

  // Narrow Android phones are 360px wide; the first iPhone SE is 320px.
  for (const width of [320, 360]) {
    for (const path of ['/', '/shots/']) {
      test(`no horizontal scroll at ${width}px on ${path}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 640 });
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        expect(widths.scroll).toBeLessThanOrEqual(widths.client);
      });
    }
  }

  test('experience drawings span the column, centered', async ({ page }) => {
    await page.goto('/');
    for (const entry of await page.locator('.ex-entry').all()) {
      const box = (await entry.boundingBox())!;
      const art = (await entry.locator('.entry-media').boundingBox())!;
      expect(art.width).toBeGreaterThanOrEqual(Math.min(box.width, 560) - 1);
      expect(Math.abs(art.x + art.width / 2 - (box.x + box.width / 2))).toBeLessThanOrEqual(1);
    }
  });

  test('each research and experience entry shows its own media', async ({ page }) => {
    await page.goto('/');
    const research = page.locator('.rs-entry .entry-media');
    const experience = page.locator('.ex-entry .entry-media');
    await expect(research).toHaveCount(3);
    await expect(experience).toHaveCount(6);
    for (const media of [...(await research.all()), ...(await experience.all())]) await expect(media).toBeVisible();
    // The media sits above the entry's text.
    const first = page.locator('.ex-entry').first();
    const art = await first.locator('.entry-media').boundingBox();
    const name = await first.locator('.ex-co').boundingBox();
    expect(art!.y + art!.height).toBeLessThanOrEqual(name!.y);
    await expect(page.locator('.rs-entry').nth(1).locator('.entry-media video')).toHaveCount(1);
    await expect(page.locator('.rs-entry').nth(1).locator('.entry-cap')).toHaveText('Damage-aware data collection. Video: RobIn Lab');
  });

  test('pinned panels are hidden', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.rs-sticky')).toBeHidden();
    await expect(page.locator('#exArt')).toBeHidden();
  });

  test('sections pad 64px top and bottom', async ({ page }) => {
    await page.goto('/');
    for (const id of ['about', 'research', 'experience', 'projects', 'shots', 'contact']) {
      const pad = await page.locator(`#${id}`).evaluate((el) => [getComputedStyle(el).paddingTop, getComputedStyle(el).paddingBottom]);
      expect(pad, id).toEqual(['64px', '64px']);
    }
    await expect(page.locator('.ex-entry').first()).toHaveCSS('padding-top', '36px');
  });

  test('About icons are 44px tap targets, lined up with the column', async ({ page }) => {
    await page.goto('/');
    const icons = page.locator('.id-icons a');
    expect(await icons.count()).toBeGreaterThanOrEqual(4);
    for (const icon of await icons.all()) {
      const box = (await icon.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // The first glyph still starts at the column's edge.
    const glyph = (await icons.first().locator('svg').boundingBox())!;
    const column = (await page.locator('#about .wrap').boundingBox())!;
    expect(Math.abs(glyph.x - column.x)).toBeLessThanOrEqual(1);
  });

  test('shots row has two columns', async ({ page }) => {
    await page.goto('/');
    const boxes = await page.locator('#shots .shot').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    expect(boxes).toHaveLength(4);
    expect(Math.abs(boxes[0] - boxes[1])).toBeLessThan(1);
    expect(boxes[2]).toBeGreaterThan(boxes[0] + 100);
  });
});

test('desktop keeps the pinned panels, without inline copies', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop layout');
  await page.goto('/');
  await expect(page.locator('.rs-sticky')).toBeVisible();
  await expect(page.locator('.entry-media')).toHaveCount(9);
  for (const media of await page.locator('.entry-media').all()) await expect(media).toBeHidden();
});
