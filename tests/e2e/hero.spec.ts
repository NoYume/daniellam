import { expect, test } from '@playwright/test';
import { FIRST_PHOTO, FOCUS_PHOTO } from './fixtures';
import { collectErrors, mockApi, pinRandom, translateY } from './helpers';

const photo = '.hero-media .hero-photo img';

test.beforeEach(async ({ page }) => {
  await pinRandom(page);
  await mockApi(page);
});

test.describe('the hero photo', () => {

  test('the hero shows the first photo with its credit and haze', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator(photo)).toHaveAttribute('data-photo', FIRST_PHOTO.id);
    await expect(page.locator(photo)).toHaveAttribute('alt', FIRST_PHOTO.alt);
    await expect(page.locator('#credit')).toHaveText(FIRST_PHOTO.credit);
    await expect(page.locator('#credit')).toHaveAttribute('href', FIRST_PHOTO.source);
    await expect(page.locator('.hero')).toHaveAttribute('data-haze', FIRST_PHOTO.haze);
    await expect(page.locator(photo)).toHaveCSS('opacity', '1');
  });

  test('the credit brightens and underlines on hover', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no hover on touch screens');
    await page.goto('/');
    const credit = page.locator('#credit');
    const underline = () => credit.evaluate((el) => getComputedStyle(el, '::before').transform);
    const before = await credit.evaluate((el) => getComputedStyle(el).color);
    // The underline is scaled to nothing at rest and to full width on hover.
    expect(await underline()).toMatch(/^matrix\(0,/);
    await credit.hover();
    await expect.poll(() => credit.evaluate((el) => getComputedStyle(el).color)).not.toBe(before);
    await expect.poll(underline).toBe('matrix(1, 0, 0, 1, 0, 0)');
  });

  test('no stray backticks from the hero markup', async ({ page }) => {
    await page.goto('/');
    expect(await page.evaluate(() => document.body.innerText)).not.toContain('`');
  });

  test('a photo with focusX is centered on its subject, and the others on their middle', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator(photo)).toHaveCSS('object-position', '50% 50%');
    const { index, count, id, focusX } = FOCUS_PHOTO;
    await page.addInitScript((r) => { Math.random = () => r; }, (index + 0.5) / count);
    await page.goto('/');
    await expect(page.locator(photo)).toHaveAttribute('data-photo', id);
    await expect(page.locator(photo)).toHaveCSS('object-position', `${focusX}% 50%`);
  });

  test('only one hero photo downloads, at one size', async ({ page }) => {
    const ids = new Set<string>();
    const files = new Set<string>();
    page.on('request', (request) => {
      const match = /\/_astro\/hero-([a-z0-9]+(?:-[a-z0-9]+)*)\./.exec(request.url());
      if (!match) return;
      ids.add(match[1]);
      files.add(request.url());
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect([...ids]).toEqual([FIRST_PHOTO.id]);
    // The preload must pick the same file as the picture, or phones download two sizes.
    expect([...files]).toHaveLength(1);
  });

  test('no console errors', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator(photo)).toHaveCSS('opacity', '1');
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  });

  test('the title shows when the hero photo fails', async ({ page }) => {
    const errors = collectErrors(page);
    await page.route(/\/_astro\/hero-/, (route) => route.abort());
    await page.goto('/');
    // The photo was chosen and requested, and never arrived.
    await expect(page.locator(photo)).toHaveAttribute('data-photo', FIRST_PHOTO.id);
    await page.waitForLoadState('load');
    expect(await page.locator(photo).evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(0);
    await expect(page.locator('h1')).toHaveText('Daniel Lam');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.hero-edu')).toBeVisible();
    // The browser reports the blocked download itself; only page errors count.
    expect(errors.filter((e) => !e.startsWith('Failed to load resource'))).toEqual([]);
  });
});

test.describe('with a light system setting', () => {
  test.use({ colorScheme: 'light' });

  test('a light system setting gets the same photos', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator(photo)).toHaveAttribute('data-photo', FIRST_PHOTO.id);
    await expect(page.locator('#credit')).toHaveText(FIRST_PHOTO.credit);
  });
});

test('scroll parallax moves the layers', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(() => translateY(page, '.hero-media')).toBeCloseTo(165, 0);
  await expect.poll(() => translateY(page, '.haze')).toBeCloseTo(90, 0);
  await expect.poll(() => translateY(page, '.hero-content')).toBeCloseTo(54, 0);
});

// The haze holds still, as in Daniel's read of v6; only the scroll parallax moves it.
test('the haze holds still', async ({ page }) => {
  await page.goto('/');
  const left = () => page.locator('.haze i').evaluate((el) => el.getBoundingClientRect().left);
  const before = await left();
  await page.waitForTimeout(1000);
  expect(await left()).toBe(before);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('reduced motion keeps the layers still', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(300);
    await expect(page.locator('.hero-media')).toHaveCSS('transform', 'none');
    await expect(page.locator('.haze')).toHaveCSS('transform', 'none');
  });
});

test('restored scroll position is applied on load', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
  // WebKit records the position to restore a moment after scrolling stops,
  // as it would for a reader who scrolled and then reloaded.
  await page.waitForTimeout(1000);
  await page.reload();
  await page.waitForLoadState('load');
  await expect
    .poll(async () => {
      const { y, h } = await page.evaluate(() => ({ y: window.scrollY, h: document.querySelector<HTMLElement>('.hero')!.offsetHeight }));
      return Math.abs((await translateY(page, '.hero-media')) - 0.55 * Math.min(y, h)) < 2 && y > 0;
    })
    .toBe(true);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('without JavaScript a hero photo still shows', async ({ page }) => {
    await page.goto('/');
    const img = page.locator('.hero-photo.is-static img');
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
    await expect(img).toHaveCSS('opacity', '1');
  });

  test('the credit still links to the photo', async ({ page }) => {
    await page.goto('/');
    const credit = page.locator('.hero-foot a.credit', { hasText: FIRST_PHOTO.credit });
    await expect(credit).toHaveAttribute('href', FIRST_PHOTO.source);
  });
});
