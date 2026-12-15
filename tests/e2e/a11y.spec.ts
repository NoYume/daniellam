import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { COVER_URL, PREVIEW_URL, mockApi, pinRandom, routePreview } from './helpers';

/** Serious and critical axe violations, one line per failing node. */
async function seriousViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.failureSummary ?? ''}`));
}

test('homepage has no serious or critical axe violations', async ({ page }) => {
  await pinRandom(page);
  await page.goto('/');
  await expect(page.locator('.hero-media .hero-photo img')).toHaveCSS('opacity', '1');
  expect(await seriousViolations(page)).toEqual([]);
});

test('404 has no serious or critical axe violations', async ({ page }) => {
  await page.goto('/nope');
  expect(await seriousViolations(page)).toEqual([]);
});

test('shots page has no serious or critical axe violations', async ({ page }) => {
  await page.goto('/shots/');
  expect(await seriousViolations(page)).toEqual([]);
});

test('shots page with the viewer open has no serious or critical axe violations', async ({ page }) => {
  await page.goto('/shots/');
  await page.locator('a.ph-link').first().click();
  await expect(page.locator('#viewer[open]')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

test('phones with the menu open have no serious or critical axe violations', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the menu is for phones');
  await page.goto('/');
  await page.locator('.bar-burger').tap();
  await expect(page.locator('#menu')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
});

test('the small link rows have a tap target at least 24px tall', async ({ page }) => {
  await page.goto('/');
  const links = page.locator('.rs-links a, .pub .links a, .pj-links a');
  expect(await links.count()).toBeGreaterThan(0);
  for (const link of await links.all()) {
    await link.evaluate((a) => a.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const hit = await link.evaluate((a) => {
      const r = a.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return [y - 11.5, y + 11.5].every((py) => document.elementFromPoint(x, py)?.closest('a') === a);
    });
    expect(hit, (await link.textContent()) ?? '').toBe(true);
  }
});

test('homepage with the music dock shown has no serious or critical axe violations', async ({ page }) => {
  await pinRandom(page);
  await routePreview(page);
  await mockApi(page, {
    track: {
      name: 'Soft Spot',
      artist: 'keshi',
      album: 'Soft Spot',
      url: 'https://open.spotify.com/track/soft-spot',
      cover: { large: COVER_URL, small: COVER_URL },
      preview: PREVIEW_URL,
      nowPlaying: false,
      playedAt: 1,
    },
  });
  await page.goto('/');
  await page.locator('#np-play').click();
  await page.evaluate(() => window.scrollTo({ top: innerHeight * 2, behavior: 'instant' }));
  await expect(page.locator('#dock.on')).toBeVisible();
  await expect(page.locator('#dock')).toHaveCSS('opacity', '1');
  expect(await seriousViolations(page)).toEqual([]);
});
