import { expect, test, type Page } from '@playwright/test';
import type { Track } from '../../src/lib/api-types';
import { mockApi, pinRandom } from './helpers';

const iu: Track = {
  name: 'Love wins all',
  artist: 'IU',
  album: 'Love wins all',
  url: 'https://open.spotify.com/track/love-wins-all',
  cover: null,
  preview: null,
  nowPlaying: false,
  playedAt: 1,
};

const firstBar = '.np-bars i >> nth=0';
const animation = (page: Page) => page.locator(firstBar).evaluate((el) => getComputedStyle(el).animationName);

test.beforeEach(async ({ page }) => {
  await pinRandom(page);
});

test('shows the last played track', async ({ page }) => {
  await mockApi(page, { track: iu });
  await page.goto('/');
  const np = page.locator('.np.on');
  await expect(np).toHaveText('Love wins all - IU');
  await expect(np).toHaveAttribute('href', iu.url);
  await expect(np).toHaveAttribute('aria-label', 'Last played: Love wins all by IU');
  await expect(np).not.toHaveAttribute('aria-hidden', /.*/);
  await expect(np).not.toHaveAttribute('tabindex', /.*/);
});

test('a track with no link keeps the ListenBrainz profile link', async ({ page }) => {
  await mockApi(page, { track: { ...iu, url: '' } });
  await page.goto('/');
  await expect(page.locator('.np.on')).toHaveAttribute('href', 'https://listenbrainz.org/user/NoYume/');
});

test('animates while playing', async ({ page }) => {
  await mockApi(page, { track: { ...iu, nowPlaying: true, playedAt: null } });
  await page.goto('/');
  await expect(page.locator('.np.on')).toHaveAttribute('aria-label', /^Now playing: /);
  expect(await animation(page)).not.toBe('none');
});

test('animates for a track that has ended too', async ({ page }) => {
  await mockApi(page, { track: iu });
  await page.goto('/');
  await expect(page.locator('.np.on')).toBeVisible();
  expect(await animation(page)).not.toBe('none');
});

test('holds still under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page, { track: { ...iu, nowPlaying: true, playedAt: null } });
  await page.goto('/');
  await expect(page.locator('.np.on')).toBeVisible();
  expect(await animation(page)).toBe('none');
});

for (const [label, opts] of [
  ['no track', { track: null }],
  ['a failed request', { track: iu, nowPlayingStatus: 500 }],
] as const) {
  test(`stays hidden with ${label}`, async ({ page }) => {
    await mockApi(page, opts);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const np = page.locator('.np');
    await expect(np).not.toHaveClass(/\bon\b/);
    await expect(np).toHaveCSS('visibility', 'hidden');
  });
}

test('shows names as text', async ({ page }) => {
  await mockApi(page, { track: { ...iu, name: '<b>x</b>' } });
  await page.goto('/');
  await expect(page.locator('.np.on .np-text')).toHaveText('<b>x</b> - IU');
  await expect(page.locator('.np b')).toHaveCount(0);
});

test("sits on the credit's line on laptops, above it on phones", async ({ page, isMobile }) => {
  await mockApi(page, { track: iu });
  await page.goto('/');
  await expect(page.locator('.np.on')).toBeVisible();
  const np = (await page.locator('.np').boundingBox())!;
  const credit = (await page.locator('#credit').boundingBox())!;
  const wrap = (await page.locator('.hero-foot .wrap').boundingBox())!;
  if (isMobile) {
    expect(np.y + np.height).toBeLessThanOrEqual(credit.y);
    // The play button ends the row now, so the row, not the line, meets the right edge.
    const row = (await page.locator('.np-row').boundingBox())!;
    expect(Math.abs(row.x + row.width - (wrap.x + wrap.width))).toBeLessThanOrEqual(2);
  } else {
    expect(Math.abs(np.y + np.height - (credit.y + credit.height))).toBeLessThanOrEqual(2);
  }
});

test("doesn't move the credit", async ({ page }) => {
  await mockApi(page, { track: iu });
  await page.route('**/api/now-playing', async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.fulfill({ json: { track: iu } });
  });
  await page.goto('/');
  await expect(page.locator('#credit')).not.toBeEmpty();
  const before = (await page.locator('#credit').boundingBox())!;
  await expect(page.locator('.np.on')).toBeVisible();
  const after = (await page.locator('#credit').boundingBox())!;
  expect(after.x).toBe(before.x);
  expect(after.y).toBe(before.y);
});

test.describe('polling', () => {
  const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);

  test('no requests while hidden, one on return', async ({ page }) => {
    await page.clock.install();
    const api = await mockApi(page, { track: iu });
    await page.goto('/');
    await expect(page.locator('.np.on')).toBeVisible();
    const start = api.nowPlayingGets();
    await setVisibility(page, 'hidden');
    await page.clock.runFor(180_000);
    expect(api.nowPlayingGets()).toBe(start);
    await setVisibility(page, 'visible');
    await expect.poll(() => api.nowPlayingGets()).toBe(start + 1);
    await page.waitForTimeout(300);
    expect(api.nowPlayingGets()).toBe(start + 1);
  });

  test('polls once a minute while visible', async ({ page }) => {
    await page.clock.install();
    const api = await mockApi(page, { track: iu });
    await page.goto('/');
    await expect(page.locator('.np.on')).toBeVisible();
    const start = api.nowPlayingGets();
    await page.clock.runFor(60_000);
    await expect.poll(() => api.nowPlayingGets()).toBe(start + 1);
  });
});
