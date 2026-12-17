import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockApi } from './helpers';

// now.yaml as the build reads it, so Daniel's real lines don't break these tests.
const NOW = JSON.parse(
  execFileSync('bun', ['-e', "process.stdout.write(JSON.stringify(Bun.YAML.parse(await Bun.file('src/content/now.yaml').text())))"], {
    encoding: 'utf8',
  }),
).now as { updated: string; working: string[]; learning: string[]; interests: string[] };

/** A CSS custom property resolved to the color the browser computes for it. */
function token(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => {
    const el = document.createElement('i');
    el.style.color = `var(${n})`;
    document.body.append(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return c;
  }, name);
}

const css = (loc: Locator, prop: string, pseudo?: string) =>
  loc.evaluate((el, [p, ps]) => getComputedStyle(el, ps ?? null).getPropertyValue(p!), [prop, pseudo] as const);

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.goto('/log/');
});

test('the header: 日誌 beside Log, then the subtitle', async ({ page }) => {
  const h1 = page.locator('main h1');
  await expect(h1).toContainText('Log');
  await expect(h1.locator('.cjk')).toHaveText('日誌');
  await expect(h1.locator('.cjk')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('main .sec-sub')).toHaveText(
    "What I'm working on, listening to and learning, plus notes on what I learned along the way.",
  );
});

test('Now: three labels in Zodiak, ivory, 30px (26px on phones)', async ({ page, isMobile }) => {
  const labels = page.locator('#now .lg-now-h');
  await expect(labels).toHaveText(['working on', 'learning', 'interests']);
  const titleFont = await css(page.locator('main h1'), 'font-family');
  const ivory = await token(page, '--text');
  for (const label of await labels.all()) {
    expect(await css(label, 'font-family')).toBe(titleFont);
    await expect(label).toHaveCSS('color', ivory);
    await expect(label).toHaveCSS('font-size', isMobile ? '26px' : '30px');
  }
});

test('Now: items are 21px in --text-2 with an accent dot', async ({ page }) => {
  const items = page.locator('#now .lg-now li');
  await expect(items).toHaveCount(NOW.working.length + NOW.learning.length + NOW.interests.length);
  const text2 = await token(page, '--text-2');
  const acc = await token(page, '--acc');
  for (const li of await items.all()) {
    await expect(li).toHaveCSS('font-size', '21px');
    await expect(li).toHaveCSS('color', text2);
    expect(await css(li, 'background-color', '::before')).toBe(acc);
  }
});

test('Now: links are ivory with a --line-2 underline at rest', async ({ page }) => {
  const links = page.locator('#now .lg-now li a');
  const n = await links.count();
  test.skip(n === 0, 'now.yaml has no links');
  const ivory = await token(page, '--text');
  const line2 = await token(page, '--line-2');
  for (const a of await links.all()) {
    await expect(a).toHaveAttribute('href', /^https:\/\//);
    await expect(a).toHaveCSS('color', ivory);
    await expect(a).toHaveCSS('border-bottom-color', line2);
    await expect(a).toHaveCSS('border-bottom-width', '1px');
  }
});

test('Now: the note says when it was updated', async ({ page }) => {
  await expect(page.locator('#now .lg-note')).toHaveText(`updated ${NOW.updated}`);
});

test('sections sit in two columns on laptops and stack on phones', async ({ page, isMobile }) => {
  const side = (await page.locator('#now .lg-side').boundingBox())!;
  const body = (await page.locator('#now .lg-body').boundingBox())!;
  if (isMobile) expect(side.y + side.height).toBeLessThanOrEqual(body.y);
  else expect(side.x + side.width).toBeLessThan(body.x);
});

test('no sideways scroll at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('the log page has no serious or critical axe violations', async ({ page }) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(' ')}`));
  expect(bad).toEqual([]);
});
