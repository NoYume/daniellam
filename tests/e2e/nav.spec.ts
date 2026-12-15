import { expect, test } from '@playwright/test';
import { TRIPS } from './shots-data';

test('bar turns solid after the first scroll', async ({ page }) => {
  await page.goto('/');
  const bar = page.locator('.bar');
  await expect(bar).not.toHaveClass(/\bsolid\b/);
  await page.evaluate(() => window.scrollBy(0, 100));
  await expect(bar).toHaveClass(/\bsolid\b/);
});

test('the solid bar blurs what scrolls under it', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.scrollBy(0, 100));
  const bar = page.locator('.bar');
  await expect(bar).toHaveClass(/\bsolid\b/);
  await expect(bar).toHaveCSS('backdrop-filter', 'blur(14px) saturate(1.2)');
});

test('name docks into the bar after the hero', async ({ page }) => {
  await page.goto('/');
  const name = page.locator('.bar-name');
  await expect(name).toHaveCSS('opacity', '0');
  await page.locator('#about').scrollIntoViewIfNeeded();
  await expect(name).toHaveCSS('opacity', '1');
});

test('current section is underlined', async ({ page }) => {
  await page.goto('/');
  await page.locator('#research').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(page.locator('.bar-links a[href$="#research"]')).toHaveClass(/\bis-active\b/);
  await expect(page.locator('.bar-links a.is-active')).toHaveCount(1);
});

test('on the shots page, shots is the current link', async ({ page }) => {
  await page.goto('/shots/');
  const current = page.locator('.bar-links a[aria-current="page"]');
  await expect(current).toHaveText('shots');
  await expect(current).toHaveAttribute('href', '/shots/');
  await expect(current).toHaveClass(/\bis-active\b/);
  const others = await page.locator('.bar-links a:not([aria-current])').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
  expect(others).toHaveLength(6);
  for (const href of others) expect(href).toMatch(/^\/(#[a-z]+|log\/)$/);
  await expect(page.locator('.bar')).toHaveClass(/\bdocked\b/);
  // Further down the page (the second trip, or the only one), the mark stays.
  await page.locator('article.trip').nth(TRIPS.length > 1 ? 1 : 0).scrollIntoViewIfNeeded();
  await expect(page.locator('.bar-links a.is-active')).toHaveCount(1);
  await expect(page.locator('.bar-links a.is-active')).toHaveText('shots');
});

test('skip link reaches the content', async ({ page, browserName }) => {
  await page.goto('/');
  const skip = page.locator('.skip');
  await expect(skip).not.toBeInViewport();
  // Safari's Tab skips links unless a setting is on; Option-Tab reaches them.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => !!document.getElementById('main')?.contains(document.activeElement))).toBe(true);
});

test('every tab stop through the bar can be seen', async ({ page, browserName }) => {
  await page.goto('/');
  const key = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  // The skip link, then the bar: the name stays out of the way until it shows.
  for (let stop = 1; stop <= 3; stop++) {
    await page.keyboard.press(key);
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      return { text: el.textContent?.trim(), seen: style.visibility === 'visible' && Number(style.opacity) > 0 };
    });
    expect(focused.seen, `tab stop ${stop} (${focused.text}) is invisible`).toBe(true);
  }
});

test('the name in the bar takes focus once it shows', async ({ page }) => {
  await page.goto('/');
  await page.locator('#about').scrollIntoViewIfNeeded();
  const name = page.locator('.bar-name');
  await expect(name).toHaveCSS('opacity', '1');
  await name.focus();
  await expect(name).toBeFocused();
});

test('log sits before contact in the bar and the menu, and links to /log/', async ({ page }) => {
  await page.goto('/');
  for (const list of ['.bar-links a', '#menu .menu-rows a']) {
    const texts = await page.locator(list).allTextContents();
    expect(texts.slice(-2)).toEqual(['log', 'contact']);
    await expect(page.locator(list).filter({ hasText: /^log$/ })).toHaveAttribute('href', '/log/');
  }
});

test('on the log page, log is the current link', async ({ page }) => {
  await page.goto('/log/');
  const current = page.locator('.bar-links a[aria-current="page"]');
  await expect(current).toHaveText('log');
  await expect(current).toHaveAttribute('href', '/log/');
  await expect(current).toHaveClass(/\bis-active\b/);
  await expect(page.locator('#menu .menu-rows a[aria-current="page"]')).toHaveText('log');
  await expect(page.locator('.bar')).toHaveClass(/\bdocked\b/);
});

test('scrolling the homepage never marks log active', async ({ page }) => {
  await page.goto('/');
  const log = page.locator('.bar-links a[href="/log/"]');
  for (const id of ['top', 'about', 'research', 'experience', 'projects', 'shots', 'contact']) {
    await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(150);
    await expect(log).not.toHaveClass(/\bis-active\b/);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the bar shows its seven links', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.bar-links a')).toHaveCount(7);
    for (const link of await page.locator('.bar-links a').all()) await expect(link).toBeAttached();
    await expect(page.locator('.bar-links')).toBeVisible();
    await expect(page.locator('.bar-burger')).toBeHidden();
    await expect(page.locator('#menu')).toBeHidden();
  });
});

test('laptops keep the seven links and no menu button', async ({ page, isMobile }) => {
  test.skip(isMobile, 'laptop layout');
  await page.goto('/');
  await expect(page.locator('.bar-links')).toBeVisible();
  await expect(page.locator('.bar-links a')).toHaveCount(7);
  await expect(page.locator('.bar-burger')).toBeHidden();
  await expect(page.locator('#menu')).toBeHidden();
});

test.describe('phone menu', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'the menu is for phones');
  });

  const burger = (page: import('@playwright/test').Page) => page.locator('.bar-burger');

  test('the bar shows a menu button instead of the links', async ({ page }) => {
    await page.goto('/');
    await expect(burger(page)).toBeVisible();
    await expect(burger(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(burger(page)).toHaveAttribute('aria-controls', 'menu');
    await expect(page.locator('.bar-links')).toBeHidden();
    await expect(page.locator('#menu')).toBeHidden();
    const box = (await burger(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test('the menu opens with the seven links and the outside links', async ({ page }) => {
    await page.goto('/');
    await burger(page).tap();
    await expect(burger(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(burger(page)).toHaveAttribute('aria-label', 'Close menu');
    const menu = page.locator('#menu');
    await expect(menu).toBeVisible();
    const rows = menu.locator('.menu-rows a');
    await expect(rows).toHaveText(['about', 'research', 'experience', 'projects', 'shots', 'log', 'contact']);
    await expect(menu.locator('.menu-foot a')).toHaveText([/GitHub/, /LinkedIn/, /R\u00e9sum\u00e9/]);
    await expect(rows.first()).toBeFocused();
    for (const row of await rows.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(52);
    for (const link of await menu.locator('.menu-foot a').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // The panel starts under the bar.
    const bar = (await page.locator('.bar').boundingBox())!;
    expect(Math.abs((await menu.boundingBox())!.y - (bar.y + bar.height))).toBeLessThanOrEqual(1);
  });

  test('Esc closes the menu and focuses the button', async ({ page }) => {
    await page.goto('/');
    await burger(page).tap();
    await expect(page.locator('#menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#menu')).toBeHidden();
    await expect(burger(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(burger(page)).toBeFocused();
  });

  test('tapping the dimmed page closes the menu', async ({ page }) => {
    await page.goto('/');
    await burger(page).tap();
    await expect(page.locator('.menu-scrim')).toBeVisible();
    const view = page.viewportSize()!;
    await page.touchscreen.tap(view.width / 2, view.height - 20);
    await expect(page.locator('#menu')).toBeHidden();
    await expect(burger(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('tapping a section closes the menu and goes there', async ({ page }) => {
    await page.goto('/');
    await burger(page).tap();
    await page.locator('#menu .menu-rows a', { hasText: 'projects' }).tap();
    await expect(page.locator('#menu')).toBeHidden();
    // The section's title lands clear of the bar, not flush under it.
    await expect
      .poll(async () => {
        const bar = (await page.locator('.bar').boundingBox())!;
        const title = (await page.locator('#projects h2').boundingBox())!;
        return Math.round(title.y - (bar.y + bar.height));
      })
      .toBeGreaterThanOrEqual(20);
  });

  test('tapping the name closes the menu', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => window.scrollTo({ top: 3000, behavior: 'instant' }));
    await burger(page).tap();
    await expect(page.locator('#menu')).toBeVisible();
    await page.locator('.bar-name').tap();
    await expect(burger(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#menu')).toBeHidden();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
  });

  test('on a short landscape screen the whole menu can be reached', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 340 });
    await page.goto('/');
    await burger(page).tap();
    const menu = page.locator('#menu');
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(340 + 0.5);
    await menu.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const last = (await page.locator('#menu .menu-foot a').last().boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(340 + 0.5);
  });

  test('the page behind the open menu is out of reach for screen readers', async ({ page }) => {
    await page.goto('/');
    await burger(page).tap();
    await expect(page.locator('#menu')).toBeVisible();
    const inert = (sel: string) => page.locator(sel).evaluate((el) => el.closest('[inert]') !== null);
    for (const sel of ['.skip', 'main', 'footer']) expect(await inert(sel), sel).toBe(true);
    expect(await inert('#menu')).toBe(false);
    await page.keyboard.press('Escape');
    for (const sel of ['.skip', 'main', 'footer']) expect(await inert(sel), sel).toBe(false);
  });

  test('the page holds still while the menu is open', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
    await burger(page).tap();
    await expect(page.locator('#menu')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');
    expect(await page.evaluate(() => Math.round(scrollY))).toBe(1200);
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
    expect(await page.evaluate(() => Math.round(scrollY))).toBe(1200);
  });

  test('Tab stays inside the open menu', async ({ page, browserName }) => {
    await page.goto('/');
    await burger(page).tap();
    await expect(page.locator('#menu .menu-rows a').first()).toBeFocused();
    const back = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
    const fwd = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.keyboard.press(back);
    await expect(burger(page)).toBeFocused();
    await page.keyboard.press(back);
    await expect(page.locator('#menu .menu-foot a').last()).toBeFocused();
    await page.keyboard.press(fwd);
    await expect(burger(page)).toBeFocused();
  });

  test('the menu marks the current section', async ({ page }) => {
    await page.goto('/');
    await page.locator('#research').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await burger(page).tap();
    await expect(page.locator('#menu .menu-rows a.is-active')).toHaveText('research');
  });

  test('on the shots page, shots is the current row', async ({ page }) => {
    await page.goto('/shots/');
    await burger(page).tap();
    const current = page.locator('#menu .menu-rows a[aria-current="page"]');
    await expect(current).toHaveText('shots');
    await expect(current).toHaveAttribute('href', '/shots/');
  });

  test('the name shows in the bar after the hero', async ({ page }) => {
    await page.goto('/');
    const name = page.locator('.bar-name');
    await expect(name).toHaveCSS('opacity', '0');
    await page.locator('#about').scrollIntoViewIfNeeded();
    await expect(name).toBeVisible();
    await expect(name).toHaveCSS('opacity', '1');
    const box = (await name.boundingBox())!;
    expect(box.x + box.width).toBeLessThan((await burger(page).boundingBox())!.x);
  });

  test('under reduced motion the menu opens without a transition', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    expect(await page.locator('#menu').evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s(, 0s)*$/);
  });

  test('widening the window past phone size closes the menu', async ({ page }) => {
    await page.goto('/');
    await burger(page).tap();
    await page.setViewportSize({ width: 1200, height: 800 });
    await expect(burger(page)).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
  });
});
