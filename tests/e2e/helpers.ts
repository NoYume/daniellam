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
  opts: { track?: Track | null; nowPlayingStatus?: number; visit?: Visit; visitStatus?: number } = {},
): Promise<{ visitPosts: () => number; nowPlayingGets: () => number }> {
  let posts = 0;
  let gets = 0;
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
