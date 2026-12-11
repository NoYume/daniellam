import { expect, test, type Page } from '@playwright/test';

test('entries in order', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#experience .ex-co')).toHaveText([
    'Salesforce',
    'Lockheed Martin',
    'RobIn Lab, UT Austin',
    'Texas Robotics',
    'Texas Marine Robotics',
    'Sustainable Building Initiative',
  ]);
});

test('meta line and bullets', async ({ page }) => {
  await page.goto('/');
  const first = page.locator('#experience .ex-entry').first();
  await expect(first.locator('.ex-meta span')).toHaveText(['Software Engineer Intern, Agentforce', 'Jun - Aug 2026', 'San Francisco']);
  await expect(first.locator('.ex-desc')).toHaveText('Voice and multi-agent planning for Agentforce.');
  await expect(first.locator('.ex-list li')).toHaveCount(3);
  await expect(page.locator('#experience .ex-entry').nth(3).locator('.ex-list li')).toHaveCount(2);
  const tmr = page.locator('#experience .ex-entry').nth(4);
  await expect(tmr.locator('.ex-meta span')).toHaveText(['Lead Simulation Engineer', 'Jan 2026 - now', 'Austin']);
  await expect(tmr.locator('.ex-desc')).toHaveText("Leading the team's buoy detection for RoboBoat 2027.");
  await expect(tmr.locator('.ex-list li')).toHaveCount(2);
  await expect(tmr.locator('.ex-list')).not.toContainText('Isaac Sim');
});

test('drawing follows the entry in the middle', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones show each entry with its own drawing (Task 15)');
  await page.goto('/');
  await expect(page.locator('#exArt svg')).toHaveCount(6);
  await expect(page.locator('#exArt svg:nth-of-type(1)')).toHaveAttribute('data-art', 'voice');
  await page.locator('.ex-entry[data-art="2"]').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(page.locator('#exArt svg:nth-of-type(3)')).toHaveClass(/\bon\b/);
  await expect(page.locator('#exArt svg:nth-of-type(3)')).toHaveAttribute('data-art', 'pour');
  await expect(page.locator('#exArt svg.on')).toHaveCount(1);
  await page.locator('.ex-entry[data-art="4"]').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(page.locator('#exArt svg:nth-of-type(5)')).toHaveClass(/\bon\b/);
  await expect(page.locator('#exArt svg:nth-of-type(5)')).toHaveAttribute('data-art', 'boat');
  await expect(page.locator('#exArt svg.on')).toHaveCount(1);
});

test('line art pauses off-screen', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones show each entry with its own drawing (Task 15)');
  await page.goto('/');
  const art = page.locator('#exArt svg').first();
  await expect(art).toHaveClass(/\bla-paused\b/);
  await page.locator('.ex-entry').first().evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(art).not.toHaveClass(/\bla-paused\b/);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(art).toHaveClass(/\bla-paused\b/);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('reduced motion stops the flow', async ({ page }) => {
    await page.goto('/');
    const flow = page.locator('#exArt .la-flow').first();
    await expect(flow).toHaveCount(1);
    expect(await flow.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });
});

const fillOf = (page: Page) =>
  page.locator('svg[data-art="pour"] path[style*="--la-bg"]').first().evaluate((el) => getComputedStyle(el).fill);
const pageBg = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

test('fills match the page background', async ({ page }) => {
  await page.goto('/');
  expect(await fillOf(page)).toBe(await pageBg(page));
});

test.describe('under forced colors', () => {
  test.use({ colorScheme: 'light' });

  test('under forced colors, fills match the forced page background', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced colors emulation is Chromium only');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/');
    const [fill, bg] = [await fillOf(page), await pageBg(page)];
    expect(fill).toBe(bg);
    expect(fill).not.toBe('rgb(14, 15, 17)');
  });

  test('under forced colors, dots and strokes take the forced text color', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced colors emulation is Chromium only');
    // The drawing's own text color is ivory, which would vanish on a light high-contrast page.
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/');
    const paint = (selector: string, property: string) =>
      page
        .locator(`#exArt svg[data-art="rooftops"] ${selector}`)
        .first()
        .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);
    const text = await page.evaluate(() => getComputedStyle(document.documentElement).color);
    expect(await paint('.la-dot', 'fill'), "a roof marker's fill").toBe(text);
    expect(await paint('.la-base', 'stroke'), "a base stroke's color").toBe(text);
  });
});

test.describe('phones fold the bullets', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'laptops show every bullet');
  });

  test('each entry starts folded, with a Details button', async ({ page }) => {
    await page.goto('/');
    const entries = page.locator('#experience .ex-entry');
    await expect(entries).toHaveCount(6);
    for (const entry of await entries.all()) {
      await expect(entry.locator('.ex-list')).toBeHidden();
      const more = entry.locator('.ex-more');
      await expect(more).toBeVisible();
      await expect(more).toHaveText('Details');
      await expect(more).toHaveAttribute('aria-expanded', 'false');
      const id = await more.getAttribute('aria-controls');
      expect(await entry.locator(`#${id}`).count()).toBe(1);
      expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('Details opens one entry and leaves the others folded', async ({ page }) => {
    await page.goto('/');
    const second = page.locator('#experience .ex-entry').nth(1);
    await second.locator('.ex-more').tap();
    await expect(second.locator('.ex-more')).toHaveAttribute('aria-expanded', 'true');
    await expect(second.locator('.ex-list')).toBeVisible();
    await expect(second.locator('.ex-list li').first()).toBeInViewport();
    await expect(page.locator('#experience .ex-entry').first().locator('.ex-list')).toBeHidden();
    await expect(page.locator('#experience .ex-entry').nth(2).locator('.ex-list')).toBeHidden();
    await second.locator('.ex-more').tap();
    await expect(second.locator('.ex-more')).toHaveAttribute('aria-expanded', 'false');
    await expect(second.locator('.ex-list')).toBeHidden();
  });

  test('each Details button names its company for screen readers', async ({ page }) => {
    await page.goto('/');
    const names: string[] = [];
    for (const entry of await page.locator('#experience .ex-entry').all()) {
      const company = (await entry.locator('.ex-co').textContent())!.trim();
      await expect(entry.getByRole('button', { name: `Details for ${company}` })).toBeVisible();
      names.push(company);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  test("if the page's script files fail to load, the bullets show and there is no Details button", async ({ page }) => {
    await page.route(/\/_astro\/.*\.js$/, (route) => route.abort());
    await page.goto('/');
    const first = page.locator('#experience .ex-entry').first();
    await expect(first.locator('.ex-list')).toBeVisible();
    await expect(first.locator('.ex-more')).toBeHidden();
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('the bullets show and there is no Details button', async ({ page }) => {
      await page.goto('/');
      const first = page.locator('#experience .ex-entry').first();
      await expect(first.locator('.ex-list')).toBeVisible();
      await expect(first.locator('.ex-more')).toBeHidden();
    });
  });
});

test('laptops show every bullet and no Details button', async ({ page, isMobile }) => {
  test.skip(isMobile, 'laptop layout');
  await page.goto('/');
  await expect(page.locator('#experience .ex-more:visible')).toHaveCount(0);
  for (const list of await page.locator('#experience .ex-list').all()) await expect(list).toBeVisible();
});
