import { expect, test } from '@playwright/test';
import { mockApi, pinRandom } from './helpers';

const line = "you're visitor no. 523 · someone was here 6m ago from austin, us";

test.beforeEach(async ({ page }) => {
  await pinRandom(page);
});

test('shows the count and the last visitor', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('#visits.on')).toHaveText(line);
});

test('counts once per tab', async ({ page }) => {
  const api = await mockApi(page);
  await page.goto('/');
  await expect(page.locator('#visits.on')).toHaveText(line);
  await page.reload();
  await expect(page.locator('#visits.on')).toHaveText(line);
  await page.goto('/shots/');
  await expect(page.locator('#visits.on')).toHaveText(line);
  expect(api.visitPosts()).toBe(1);
});

test('counts every load when storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
  });
  const api = await mockApi(page);
  await page.goto('/');
  await expect(page.locator('#visits.on')).toHaveText(line);
  await page.reload();
  await expect(page.locator('#visits.on')).toHaveText(line);
  expect(api.visitPosts()).toBe(2);
});

test('stays hidden on failure', async ({ page }) => {
  await mockApi(page, { visitStatus: 500 });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const visits = page.locator('#visits');
  await expect(visits).not.toHaveClass(/\bon\b/);
  await expect(visits).toHaveCSS('visibility', 'hidden');
});

test('reserves its line', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/visit', async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.fulfill({ json: { count: 523, previous: null } });
  });
  await page.goto('/');
  const footer = page.locator('footer');
  await expect(page.locator('#visits')).toBeAttached();
  const before = (await footer.boundingBox())!.height;
  await expect(page.locator('#visits.on')).toBeVisible();
  expect((await footer.boundingBox())!.height).toBe(before);
});

test('sits where the hero credit was: left, on the penguin row', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones give the wrapped line its own row');
  await mockApi(page);
  await page.goto('/');
  const visits = page.locator('#visits.on');
  await expect(visits).toBeVisible();
  const footer = (await page.locator('footer').boundingBox())!;
  const text = (await visits.boundingBox())!;
  const name = (await page.locator('footer .foot-r').boundingBox())!;
  expect(Math.abs(text.x - footer.x)).toBeLessThanOrEqual(1);
  expect(text.x + text.width).toBeLessThanOrEqual(name.x);
  // Vertically centered on the penguin and name.
  expect(Math.abs(text.y + text.height / 2 - (name.y + name.height / 2))).toBeLessThanOrEqual(2);
});
