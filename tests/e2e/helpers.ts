import type { Page } from '@playwright/test';
import type { Track, Visit } from '../../src/lib/api-types';

/** Collects console errors and uncaught page errors for the life of the page. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Pins Math.random to 0, so the hero picks the first photo (see fixtures.ts). */
export async function pinRandom(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
}

/** The vertical offset of an element's computed transform, in px. */
export async function translateY(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluate((el) => {
    const t = getComputedStyle(el).transform;
    return t === 'none' ? 0 : new DOMMatrixReadOnly(t).m42;
  });
}

/**
 * Answers the Worker's /api routes, which `astro preview` doesn't serve.
 * The default visit is no. 523, with a visitor from Austin 6 minutes ago.
 */
export async function mockApi(
  page: Page,
  opts: {
    track?: Track | null;
    nowPlayingStatus?: number;
    visit?: Visit;
    visitStatus?: number;
    /** The log page's plays; answered as { tracks }. */
    recent?: Track[];
    recentStatus?: number;
    /** Holds the /api/recent answer back this long, in ms. */
    recentDelay?: number;
  } = {},
): Promise<{ visitPosts: () => number; nowPlayingGets: () => number }> {
  let posts = 0;
  let gets = 0;
  await page.route('**/api/recent', async (route) => {
    if (opts.recentDelay) await new Promise((r) => setTimeout(r, opts.recentDelay));
    return route.fulfill({ status: opts.recentStatus ?? 200, json: { tracks: opts.recent ?? [] } });
  });
  await page.route('**/api/now-playing', (route) => {
    gets++;
    return route.fulfill({ status: opts.nowPlayingStatus ?? 200, json: { track: opts.track ?? null } });
  });
  await page.route('**/api/visit', (route) => {
    if (route.request().method() === 'POST') posts++;
    const visit = opts.visit ?? { count: 523, previous: { city: 'Austin', country: 'US', at: Date.now() - 6 * 60_000 } };
    return route.fulfill({ status: opts.visitStatus ?? 200, json: visit });
  });
  return { visitPosts: () => posts, nowPlayingGets: () => gets };
}

/** Where the tests' song preview lives; routePreview answers it, so no test reaches Apple. */
export const PREVIEW_URL = 'https://audio-ssl.itunes.apple.com/test/soft-spot.wav';
/** The tests' cover image; routePreview answers it with the site's touch icon. */
export const COVER_URL = 'https://i.scdn.co/image/test-cover';

/**
 * A mono 8-bit WAV at 22050 Hz: an 80 Hz and a 1 kHz tone whose loudness swings twice a
 * second, so the bars' bands have something to follow.
 */
export function toneWav(seconds: number): Buffer {
  const rate = 22050;
  const n = Math.round(rate * seconds);
  const wav = Buffer.alloc(44 + n);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + n, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28); // bytes per second
  wav.writeUInt16LE(1, 32); // block align
  wav.writeUInt16LE(8, 34); // bits per sample
  wav.write('data', 36);
  wav.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const swing = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2 * t);
    const v = swing * (0.6 * Math.sin(2 * Math.PI * 80 * t) + 0.35 * Math.sin(2 * Math.PI * 1000 * t));
    wav[44 + i] = Math.round(128 + 120 * v);
  }
  return wav;
}

/** Answers the preview with a tone (or a bare status) and the cover with a small image. */
export async function routePreview(page: Page, opts: { status?: number; seconds?: number } = {}): Promise<{ gets: () => number }> {
  let gets = 0;
  const body = opts.status ? undefined : toneWav(opts.seconds ?? 30);
  await page.route(PREVIEW_URL, (route) => {
    gets++;
    if (opts.status) return route.fulfill({ status: opts.status, body: '' });
    return route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' }, body });
  });
  await page.route(COVER_URL, (route) => route.fulfill({ path: 'public/apple-touch-icon.png', contentType: 'image/png' }));
  return { gets: () => gets };
}
