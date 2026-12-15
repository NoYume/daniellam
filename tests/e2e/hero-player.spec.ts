import { expect, test, type Page } from '@playwright/test';
import type { Track } from '../../src/lib/api-types';
import { COVER_URL, PREVIEW_URL, mockApi, pinRandom, routePreview } from './helpers';

const softSpot: Track = {
  name: 'Soft Spot',
  artist: 'keshi',
  album: 'Soft Spot',
  url: 'https://open.spotify.com/track/soft-spot',
  cover: { large: COVER_URL, small: COVER_URL },
  preview: PREVIEW_URL,
  nowPlaying: false,
  playedAt: 1,
};

const button = (page: Page) => page.locator('#np-play');
const firstBar = (page: Page) => page.locator('.np-bars i').first();

async function open(page: Page, track: Track = softSpot): Promise<void> {
  await mockApi(page, { track });
  await page.goto('/');
  await expect(page.locator('.np.on')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await pinRandom(page);
});

test.describe('the hero button', () => {
  test.beforeEach(async ({ page }) => {
    await routePreview(page);
  });

  test('the button sits after the song with its name', async ({ page }) => {
    await open(page);
    await expect(button(page)).toBeVisible();
    await expect(button(page)).toHaveAccessibleName('Play a preview of Soft Spot');
    const np = (await page.locator('.np').boundingBox())!;
    const b = (await button(page).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(np.x + np.width);
  });

  test('play and pause', async ({ page }) => {
    await open(page);
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName('Pause Soft Spot');
    await expect(button(page)).toHaveClass(/\bplaying\b/);
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName('Play a preview of Soft Spot');
    await expect(button(page)).not.toHaveClass(/\bplaying\b/);
  });

  test('a press in the tap area plays it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'checked with a mouse on laptops');
    await open(page);
    const b = (await button(page).boundingBox())!;
    await page.mouse.click(b.x + b.width / 2 + 14, b.y + b.height / 2);
    await expect(button(page)).toHaveAccessibleName('Pause Soft Spot');
  });

  test('the bars follow the music while it plays', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', "headless WebKit's Web Audio isn't verified; its fallback is the bounce");
    await open(page);
    await button(page).click();
    await expect(page.locator('.np-bars')).toHaveClass(/\blive\b/);
    const read = () => firstBar(page).evaluate((el) => (el as HTMLElement).style.transform);
    const first = await read();
    await expect.poll(read, { timeout: 5000 }).not.toBe(first);
  });

  test('the bars bounce again after a pause', async ({ page }) => {
    await open(page);
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName('Pause Soft Spot');
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName('Play a preview of Soft Spot');
    await expect(page.locator('.np-bars')).not.toHaveClass(/\blive\b/);
    expect(await firstBar(page).evaluate((el) => getComputedStyle(el).animationName)).toBe('np-bounce');
  });

  test('the bars hold still under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName('Pause Soft Spot');
    await page.waitForTimeout(500);
    await expect(page.locator('.np-bars')).not.toHaveClass(/\blive\b/);
    expect(await firstBar(page).evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });

  test("asks Safari for a playback session, so the phone's silent switch doesn't mute it", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
    });
    await open(page);
    expect(await page.evaluate(() => (navigator as unknown as { audioSession: { type: string } }).audioSession.type)).toBe('auto');
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName('Pause Soft Spot');
    expect(await page.evaluate(() => (navigator as unknown as { audioSession: { type: string } }).audioSession.type)).toBe('playback');
  });

  test('leaving the page stops the music', async ({ page }) => {
    await open(page);
    await button(page).click();
    await expect(button(page)).toHaveAccessibleName('Pause Soft Spot');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await expect(button(page)).toHaveAccessibleName('Play a preview of Soft Spot');
  });
});

test.describe('no preview', () => {
  const note = (page: Page) => page.locator('.pv-note');

  test('no preview dims the button and shows the note', async ({ page }) => {
    await open(page, { ...softSpot, preview: null });
    await expect(button(page)).toHaveCSS('opacity', '0.4');
    const b = (await button(page).boundingBox())!;
    const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await page.mouse.click(at.x, at.y);
    await expect(note(page)).toBeVisible();
    await expect(note(page)).toHaveText('no preview for this song');
    await expect(note(page)).toHaveAttribute('role', 'status');
    const n = (await note(page).boundingBox())!;
    // Just above the point and spanning it (moved left when the screen's edge is near).
    expect(Math.abs(n.y + n.height - (at.y - 12))).toBeLessThanOrEqual(4);
    expect(n.x - 24).toBeLessThanOrEqual(at.x);
    expect(at.x).toBeLessThanOrEqual(n.x + n.width + 24);
    // The class, not the fade's end: Linux WebKit sometimes stalls a transition short of its end.
    await expect(note(page)).not.toHaveClass(/\bon\b/, { timeout: 3000 });
  });

  test('from the keyboard the note sits beside the button', async ({ page }) => {
    await open(page, { ...softSpot, preview: null });
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect(note(page)).toBeVisible();
    const b = (await button(page).boundingBox())!;
    const n = (await note(page).boundingBox())!;
    const right = b.x + b.width;
    const middle = b.y + b.height / 2;
    expect(Math.abs(n.y + n.height - (middle - 12))).toBeLessThanOrEqual(4);
    expect(n.x - 24).toBeLessThanOrEqual(right);
    expect(right).toBeLessThanOrEqual(n.x + n.width + 24);
  });

  test('a preview link that fails acts like no preview', async ({ page }) => {
    await routePreview(page, { status: 404 });
    await open(page);
    await button(page).click();
    await expect(note(page)).toBeVisible();
    await expect(button(page)).toHaveClass(/\bnone\b/);
    await expect(button(page)).toHaveAccessibleName('Play a preview of Soft Spot');
  });

  test('the note stays inside the screen', async ({ page }) => {
    await open(page, { ...softSpot, preview: null });
    const vw = page.viewportSize()!.width;
    const b = (await button(page).boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(note(page)).toHaveClass(/\bon\b/);
    let n = (await note(page).boundingBox())!;
    expect(n.x).toBeGreaterThanOrEqual(0);
    expect(n.x + n.width).toBeLessThanOrEqual(vw);
    await expect(note(page)).not.toHaveClass(/\bon\b/, { timeout: 3000 });
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect(note(page)).toHaveClass(/\bon\b/);
    n = (await note(page).boundingBox())!;
    expect(n.x).toBeGreaterThanOrEqual(0);
    expect(n.x + n.width).toBeLessThanOrEqual(vw);
  });

  test('screen readers can reach the note while it speaks', async ({ page }) => {
    await open(page, { ...softSpot, preview: null });
    // Fading with opacity only keeps the live region in the accessibility tree.
    expect(await note(page).evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');
    await button(page).click();
    await expect(note(page)).toHaveText('no preview for this song');
    await expect(note(page)).not.toHaveClass(/\bon\b/, { timeout: 3000 });
    // Cleared once hidden, so the next press is a fresh announcement.
    await expect(note(page)).toHaveText('');
  });

  test("a failed song isn't tried again", async ({ page }) => {
    const preview = await routePreview(page, { status: 404 });
    await open(page);
    await button(page).click();
    await expect(button(page)).toHaveClass(/\bnone\b/);
    await expect(note(page)).not.toHaveClass(/\bon\b/, { timeout: 3000 });
    const gets = preview.gets();
    await button(page).click();
    await expect(note(page)).toBeVisible();
    await page.waitForTimeout(300);
    expect(preview.gets()).toBe(gets);
  });
});
