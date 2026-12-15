import { expect, test, type Page } from '@playwright/test';
import { collectErrors, mockApi, pinRandom } from './helpers';

// Today's penguin before the rig (Noun Project icon 1181772): its belly cutouts and its body, in drawing units.
const ORIGINAL = ['M19.226,65.749 c-0.228-8.07,10.911-17.276,10.911-17.276C21.158,57.338,19.226,65.749,19.226,65.749z M53.968,11.723 c0.753,0,1.363,0.61,1.363,1.364c0,0.753-0.61,1.364-1.363,1.364s-1.364-0.611-1.364-1.364 C52.604,12.333,53.215,11.723,53.968,11.723z M63.6,59.617c-0.227,6.787-1.114,13.68-3.775,19.98 c-0.63,1.491-1.512,4.304-2.751,5.474c-6.023,5.682-12.502,0.605-12.502,0.605c-11.214-10.759-3.686-28.794-3.686-28.794 c1.618-2.425,0.503-9.546,0.503-9.547c-0.65-4.149-0.32-7.877,0.612-12c0.979-4.334,2.012-9.036,4.064-13 c1.847,1.481,3.074-0.49,5.553-0.758c1.672-0.181,5.625,1.746,6.308,0c-2.588,6.628,2.978,12.892,4.753,18.961 c1.071,3.661,0.83,7.078,0.925,10.848C63.671,54.128,63.69,56.874,63.6,59.617z M72.035,52.139c-0.742-0.9-1.209-1.438-1.209-1.438 C71.196,51.088,71.604,51.577,72.035,52.139c2.737,3.325,9.239,11.646,10.044,16.564C82.079,68.703,75.984,57.273,72.035,52.139z', 'M80.791,62.49l-15.609-21.52c0,0-10.003-15.003-3.94-23.944l8.033-5.607c0,0,0.454-2.424-7.274-1.591 c0,0-9.095-5.91-15.61,0.682c0,0-4.091,3.106-2.879,14.927c0,0-2.273,11.821-12.502,20.838c0,0-16.215,12.996-12.692,24.702 c0,0,1.137,0.91,1.818-1.591c0,0,3.069-6.365,8.752-11.025c0,0,5.911-3.41,6.706-8.865c0,0-1.478,15.344,2.842,29.21 c0,0,2.045,5.456-2.956,8.64c0,0-9.889,3.863,1.364,3.182c0,0,4.319-1.022,6.365-0.682c0,0-1.478,2.272,4.66,2.728 c0,0,3.979,0.113,4.547,1.25c0,0,1.591-0.682,2.614,0c0,0,1.136,0.568,1.421-0.284c0,0,0.966-0.284,1.648,0.113 c0,0,0.795-0.057,0.397-1.647c0,0,1.193,1.137,1.477,1.079c0,0,0.797,0,0.966-1.079c0,0,2.502,1.591,2.16-0.397 c0,0,0.228-1.137,1.592-0.114c0,0,2.217-0.454-0.739-2.387c0,0-1.762-1.137-5.684-1.648c0,0-1.136,0,0.854-3.522 c0,0,6.521-9.168,6.367-30.536c0,0,11.667,16.668,15.909,17.881C81.396,71.279,84.883,69.917,80.791,62.49z M19.226,65.749 c-0.228-8.07,10.911-17.276,10.911-17.276C21.158,57.338,19.226,65.749,19.226,65.749z M53.968,11.723 c0.753,0,1.363,0.61,1.363,1.364c0,0.753-0.61,1.364-1.363,1.364s-1.364-0.611-1.364-1.364 C52.604,12.333,53.215,11.723,53.968,11.723z M63.6,59.617c-0.227,6.787-1.114,13.68-3.775,19.98 c-0.63,1.491-1.512,4.304-2.751,5.474c-6.023,5.682-12.502,0.605-12.502,0.605c-11.214-10.759-3.686-28.794-3.686-28.794 c1.618-2.425,0.503-9.546,0.503-9.547c-0.65-4.149-0.32-7.877,0.612-12c0.979-4.334,2.012-9.036,4.064-13 c1.847,1.481,3.074-0.49,5.553-0.758c1.672-0.181,5.625,1.746,6.308,0c-2.588,6.628,2.978,12.892,4.753,18.961 c1.071,3.661,0.83,7.078,0.925,10.848C63.671,54.128,63.69,56.874,63.6,59.617z M72.035,52.139c-0.742-0.9-1.209-1.438-1.209-1.438 C71.196,51.088,71.604,51.577,72.035,52.139c2.737,3.325,9.239,11.646,10.044,16.564C82.079,68.703,75.984,57.273,72.035,52.139z'];

// Draws an SVG string at 280 px and returns its alpha channel.
async function alphaOf(page: Page, svg: string): Promise<number[]> {
  return page.evaluate(async (markup) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 280;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, 280, 280);
    const d = ctx.getImageData(0, 0, 280, 280).data;
    const out: number[] = [];
    for (let i = 3; i < d.length; i += 4) out.push(d[i]);
    return out;
  }, svg);
}

test.describe('the rig', () => {
  test('standing, it matches the original silhouette', async ({ page }) => {
    await mockApi(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const rig = await page.locator('footer svg.pg').evaluate((svg) => {
      const s = svg.cloneNode(true) as SVGSVGElement;
      s.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      s.setAttribute('width', '280');
      s.setAttribute('height', '280');
      s.removeAttribute('class');
      return s.outerHTML.replace(/var\(--pg-[a-z]+\)/g, '#000');
    });
    expect(rig).toContain('viewBox="0 0 100 100"');
    const original =
      '<svg xmlns="http://www.w3.org/2000/svg" width="280" height="280" viewBox="0 0 100 100">' +
      ORIGINAL.map((d) => `<path d="${d}" fill="#000"/>`).join('') +
      '</svg>';
    const [a, b] = [await alphaOf(page, rig), await alphaOf(page, original)];
    const filled = b.filter((v) => v > 128).length;
    const differ = a.filter((v, i) => Math.abs(v - b[i]) > 128).length;
    expect(filled).toBeGreaterThan(10_000);
    expect(differ).toBeLessThan(40);
  });

  test('the far foot uses --pg-far', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    const far = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--pg-far').trim());
    expect(far).toBe('#6b7078');
    await expect(page.locator('footer svg.pg .r-foot-b use')).toHaveAttribute('fill', 'var(--pg-far)');
  });

  test('it draws at 30 px beside the name', async ({ page }) => {
    const errors = collectErrors(page);
    await mockApi(page);
    await pinRandom(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const box = (await page.locator('footer svg.pg').boundingBox())!;
    expect(box.width).toBeCloseTo(35.7, 1);
    const name = (await page.locator('footer .foot-r').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(name.x - 4);
    expect(errors).toEqual([]);
  });
});

const FEET = 0.94 * 35.7;

async function toFooter(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
}
async function toTop(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
}
// Linux WebKit draws no frames for about 2 s while the homepage loads, then the hop
// takes about 1.6 s, so a slow CI runner needs more than 4 s to see the penguin start.
const START = 10_000;

// Opens the homepage, scrolls to the footer and waits for the penguin to start patrolling.
async function patrolling(page: Page): Promise<void> {
  await mockApi(page);
  await pinRandom(page);
  await page.goto('/');
  await toFooter(page);
  await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', 'patrol', { timeout: START });
}
async function boxes(page: Page) {
  const actor = (await page.locator('footer .pg-actor').boundingBox())!;
  const footer = (await page.locator('footer').boundingBox())!;
  return { actor, footer };
}

test.describe('patrol', () => {
  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('it sits beside the name', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('footer .pg-spot svg.pg')).toBeVisible();
      await expect(page.locator('footer .pg-actor')).toHaveCount(0);
    });
  });

  test('under reduced motion it stays beside the name', async ({ page }) => {
    await mockApi(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await toFooter(page);
    const before = (await page.locator('footer svg.pg').boundingBox())!;
    await page.waitForTimeout(3000);
    await expect(page.locator('footer .pg-actor')).toHaveCount(0);
    await expect(page.locator('footer .pg-spot svg.pg')).toHaveCount(1);
    expect(await page.locator('footer svg.pg').boundingBox()).toEqual(before);
  });

  test('it hops onto the line, then walks', async ({ page }) => {
    const errors = collectErrors(page);
    await patrolling(page);
    const { actor, footer } = await boxes(page);
    // Absolute positions start inside the 1 px top border; the feet sit half a pixel under it, as in the mockup.
    expect(Math.abs(actor.y + FEET - (footer.y + 1.5))).toBeLessThan(0.5);
    await page.waitForTimeout(1000);
    expect((await boxes(page)).actor.x).not.toBeCloseTo(actor.x, 0);
    expect(errors).toEqual([]);
  });

  test('the name and visitor line stay put', async ({ page }) => {
    await mockApi(page);
    await pinRandom(page);
    await page.goto('/');
    await expect(page.locator('#visits')).toHaveClass(/on/);
    const offsets = () =>
      page.evaluate(() => {
        const f = document.querySelector('footer')!.getBoundingClientRect();
        return ['.foot-r', '#visits'].map((s) => {
          const r = document.querySelector(s)!.getBoundingClientRect();
          return [r.x - f.x, r.y - f.y, r.width, r.height];
        });
      });
    const before = await offsets();
    await toFooter(page);
    await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', 'patrol', { timeout: START });
    await page.waitForTimeout(2000);
    expect(await offsets()).toEqual(before);
  });

  test('it pauses off screen', async ({ page }) => {
    await patrolling(page);
    await toTop(page);
    const t = () => page.locator('footer .pg-actor').evaluate((el) => (el as HTMLElement).style.transform);
    // In Linux WebKit the penguin can still step a fraction of a pixel well after the
    // scroll, so wait until it has paused before checking that it stays put.
    await expect(page.locator('footer svg.pg')).toHaveClass(/\bpaused\b/, { timeout: 10_000 });
    const before = await t();
    await page.waitForTimeout(1500);
    expect(await t()).toBe(before);
  });

  test('turning on reduced motion sends it home', async ({ page }) => {
    await patrolling(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('footer .pg-actor')).toHaveCount(0, { timeout: 500 });
    await expect(page.locator('footer .pg-spot svg.pg')).toHaveCount(1);
    await expect(page.locator('footer svg.pg')).not.toHaveClass(/walk|face-left/);
  });

  test('a narrower window brings it back onto the line', async ({ page }) => {
    await patrolling(page);
    await page.setViewportSize({ width: 360, height: 700 });
    await toFooter(page);
    await expect
      .poll(async () => {
        const { actor, footer } = await boxes(page);
        return actor.x + actor.width <= footer.x + footer.width + 0.5;
      }, { timeout: 2000 })
      .toBe(true);
  });

  test('on a 320 px phone it stays on the line', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await patrolling(page);
    for (let i = 0; i < 24; i++) {
      const { actor, footer } = await boxes(page);
      expect(actor.x).toBeGreaterThanOrEqual(footer.x - 0.5);
      expect(actor.x + actor.width).toBeLessThanOrEqual(footer.x + footer.width + 0.5);
      await page.waitForTimeout(250);
    }
  });

  test('coming back to the footer does not hop again', async ({ page }) => {
    await patrolling(page);
    await page.locator('footer .pg-actor').evaluate((el) => {
      const w = window as unknown as { pgStates: string[] };
      w.pgStates = [];
      new MutationObserver(() => w.pgStates.push(el.getAttribute('data-state')!)).observe(el, { attributes: true });
    });
    await toTop(page);
    await page.waitForTimeout(700);
    await toFooter(page);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as unknown as { pgStates: string[] }).pgStates)).not.toContain('hop');
  });
});

// The penguin walks, so clicks skip Playwright's wait for a still element.
const poke = (page: Page) => page.locator('footer .pg-actor').click({ force: true });

test.describe('clicks', () => {
  test('a click says hi!', async ({ page }) => {
    await patrolling(page);
    await poke(page);
    const say = page.locator('footer .pg-say');
    await expect(say).toHaveClass(/\bon\b/);
    await expect(say).toHaveText('hi!');
    await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', 'busy');
  });

  test('three fast clicks complain', async ({ page }) => {
    await patrolling(page);
    for (let i = 0; i < 3; i++) {
      await poke(page);
      await page.waitForTimeout(100);
    }
    expect(['ow!', 'hey!!!', 'oof']).toContain(await page.locator('footer .pg-say').textContent());
  });

  test('the bubble is 12.5px mono on the surface color', async ({ page }) => {
    await patrolling(page);
    await poke(page);
    const style = await page.locator('footer .pg-say').evaluate((el) => {
      const c = getComputedStyle(el);
      const probe = document.createElement('i');
      probe.style.color = 'var(--surface)';
      document.body.append(probe);
      const surface = getComputedStyle(probe).color;
      probe.remove();
      return { size: c.fontSize, family: c.fontFamily, bg: c.backgroundColor, surface };
    });
    expect(style.size).toBe('12.5px');
    expect(style.family).toContain('JetBrains Mono');
    expect(style.bg).toBe(style.surface);
  });

  test('under reduced motion a click does nothing', async ({ page }) => {
    await mockApi(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await toFooter(page);
    await page.locator('footer .pg-spot').click();
    await page.waitForTimeout(300);
    await expect(page.locator('footer .pg-say.on')).toHaveCount(0);
    await expect(page.locator('footer svg.pg')).not.toHaveClass(/wave|ouch/);
  });

  test('a burst of clicks leaves it patrolling', async ({ page }) => {
    await patrolling(page);
    for (let i = 0; i < 8; i++) {
      await poke(page);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(4000);
    await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', 'patrol');
    await expect(page.locator('footer svg.pg')).not.toHaveClass(/\b(wave|dance|ouch)\b/);
    const x = (await boxes(page)).actor.x;
    await page.waitForTimeout(1000);
    expect((await boxes(page)).actor.x).not.toBeCloseTo(x, 0);
  });
});

test.describe('carrying', () => {
  // The actor's top when standing on the line, and the area it can be carried in.
  async function setup(page: Page) {
    await patrolling(page);
    const { actor, footer } = await boxes(page);
    const lift = await page.locator('footer').evaluate((f) => (f as HTMLElement).offsetHeight);
    return { lineTop: actor.y, footer, lift, cx: actor.x + actor.width / 2, cy: actor.y + actor.height / 2 };
  }
  const top = async (page: Page) => (await boxes(page)).actor.y;

  test('held still, it is picked up', async ({ page }) => {
    const { cx, cy } = await setup(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', 'carry');
    await page.mouse.up();
  });

  test('dragged up, it flies and talks', async ({ page }) => {
    const { cx, cy, lineTop } = await setup(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 70, { steps: 10 });
    await page.waitForTimeout(2000);
    expect(Math.abs(lineTop - 75 - (await top(page)))).toBeLessThan(8);
    expect(['i can fly :)', 'yayyy!', 'yippee!', 'look at me :)']).toContain(
      await page.locator('footer .pg-say.on').textContent(),
    );
    await page.mouse.up();
  });

  test("it can't go higher than the footer is tall, or below the line", async ({ page }) => {
    const { cx, cy, lineTop, lift, footer } = await setup(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, Math.max(5, lineTop - 400), { steps: 12 });
    await page.waitForTimeout(800);
    expect(Math.abs(lineTop - lift - (await top(page)))).toBeLessThan(1);
    await page.mouse.move(cx, footer.y + 100, { steps: 12 });
    await page.waitForTimeout(800);
    expect(Math.abs(lineTop - (await top(page)))).toBeLessThan(1);
    await page.mouse.up();
  });

  test('let go, it lands on the line', async ({ page }) => {
    const { cx, cy, lineTop } = await setup(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 90, { steps: 10 });
    await page.waitForTimeout(400);
    await page.mouse.up();
    await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', /patrol|busy/, { timeout: 2000 });
    expect(Math.abs(lineTop - (await top(page)))).toBeLessThan(1);
  });

  test('the bubble stays inside the footer', async ({ page }) => {
    const { cx, cy, footer } = await setup(page);
    const say = page.locator('footer .pg-say');
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(footer.x + footer.width + 50, cy - 60, { steps: 12 });
    await page.waitForTimeout(700);
    await expect(say).toHaveClass(/\bon\b/);
    let b = (await say.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(footer.x + footer.width + 0.5);
    await page.mouse.move(footer.x - 50, cy - 60, { steps: 12 });
    await page.waitForTimeout(700);
    b = (await say.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(footer.x - 0.5);
    await page.mouse.up();
  });

  test('only the penguin blocks touch scrolling', async ({ page }) => {
    await patrolling(page);
    const ta = (sel: string) => page.locator(sel).evaluate((el) => getComputedStyle(el).touchAction);
    expect(await ta('footer .pg-actor')).toBe('none');
    expect(await ta('footer')).toBe('auto');
  });

  test('a cancelled carry still drops', async ({ page }) => {
    const { cx, cy, lineTop } = await setup(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 80, { steps: 10 });
    await page.waitForTimeout(300);
    await page
      .locator('footer .pg-actor')
      .evaluate((el) => el.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })));
    await expect.poll(async () => Math.abs(lineTop - (await top(page))) < 1, { timeout: 2000 }).toBe(true);
    await page.mouse.up();
  });
});

test.describe('after review', () => {
  test("the penguin's code loads only as the footer comes near", async ({ page }) => {
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await mockApi(page);
    await pinRandom(page);
    await page.goto('/');
    await page.waitForLoadState('load');
    expect(urls.filter((u) => /penguin/i.test(u))).toEqual([]);
    // Nor do its moves sit in the stylesheets the page waits for.
    const blocking = await page.evaluate(() =>
      [...document.styleSheets].flatMap((sh) => [...sh.cssRules].map((r) => r.cssText)).join('\n'),
    );
    expect(blocking).not.toContain('pg-w-all');
    await toFooter(page);
    await expect.poll(() => urls.some((u) => /penguin.*\.js/i.test(u))).toBe(true);
    await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', 'patrol', { timeout: START });
  });

  test('reduced motion turned on mid-hop sends it home without errors', async ({ page }) => {
    const errors = collectErrors(page);
    await mockApi(page);
    await pinRandom(page);
    await page.goto('/');
    await toFooter(page);
    await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', 'hop', { timeout: START });
    await page.waitForTimeout(250);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(900);
    await expect(page.locator('footer .pg-actor')).toHaveCount(0);
    await expect(page.locator('footer .pg-spot svg.pg')).toHaveCount(1);
    await expect(page.locator('footer svg.pg')).not.toHaveClass(/\b(land|takeoff)\b/);
    expect(errors).toEqual([]);
  });

  for (const how of ['blur', 'lostpointercapture'] as const) {
    test(`a carry that loses the pointer (${how}) still drops`, async ({ page }) => {
      await patrolling(page);
      const start = (await boxes(page)).actor;
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(start.x + start.width / 2, start.y - 70, { steps: 10 });
      await page.waitForTimeout(300);
      if (how === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      else await page.locator('footer .pg-actor').evaluate((el) => el.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 1 })));
      await expect.poll(async () => Math.abs((await boxes(page)).actor.y - start.y) < 1, { timeout: 2000 }).toBe(true);
      await expect(page.locator('footer .pg-actor')).toHaveAttribute('data-state', /patrol|busy/, { timeout: 2000 });
      await page.mouse.up();
    });
  }

  test('it reaches the line even if animations never report finishing', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Animation.prototype, 'finished', { get: () => new Promise(() => {}) });
    });
    await patrolling(page);
  });

  test('a phone toolbar showing and hiding does not stall the walk', async ({ page, isMobile }) => {
    // Only phones have toolbars; a desktop window that grows scrolls the footer away instead.
    test.skip(!isMobile, 'phones only');
    await patrolling(page);
    const { width } = page.viewportSize()!;
    // Adds up the distance walked: on a slow runner it can reach the edge and turn back.
    let last = (await boxes(page)).actor.x;
    let walked = 0;
    for (let i = 0; i < 20; i++) {
      await page.setViewportSize({ width, height: i % 2 ? 760 : 700 });
      await toFooter(page);
      await page.waitForTimeout(100);
      const x = (await boxes(page)).actor.x;
      walked += Math.abs(x - last);
      last = x;
    }
    expect(walked).toBeGreaterThan(40);
  });
});
