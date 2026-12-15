import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Track } from '../../src/lib/api-types';
import { COVER_URL, PREVIEW_URL, collectErrors, mockApi, routePreview } from './helpers';

const MISSING_URL = 'https://audio-ssl.itunes.apple.com/test/missing.wav';

function track(i: number, over: Partial<Track> = {}): Track {
  return {
    name: `Song ${i}`,
    artist: `Artist ${i}`,
    album: `Album ${i}`,
    url: `https://open.spotify.com/track/t${i}`,
    cover: { large: COVER_URL, small: COVER_URL },
    preview: PREVIEW_URL,
    nowPlaying: false,
    playedAt: Date.now() - (i + 1) * 3_600_000,
    ...over,
  };
}
const ten = () => Array.from({ length: 10 }, (_, i) => track(i));

const mu = (page: Page) => page.locator('#mu');
const btn = (page: Page, i: number) => page.locator(`#mu [data-track="${i}"]`);
const rows = (page: Page) => page.locator('#mu .mu-row');

async function open(page: Page, recent: Track[] = ten(), extra: Parameters<typeof mockApi>[1] = {}): Promise<void> {
  await mockApi(page, { recent, ...extra });
  await routePreview(page);
  await page.goto('/log/');
}

test('the latest play is big, the other nine are rows', async ({ page }) => {
  await open(page);
  await expect(page.locator('#mu .mu-feat')).toHaveCount(1);
  await expect(rows(page)).toHaveCount(9);
  await expect(page.locator('#music .lg-h')).toHaveText('Recent music');
  await expect(page.locator('#music .lg-note')).toHaveText('my last 10 plays');
  const title = page.locator('#mu .mu-feat .mu-name');
  await expect(title).toHaveText('Song 0');
  expect(await title.evaluate((el) => getComputedStyle(el).fontFamily)).toBe(
    await page.locator('main h1').evaluate((el) => getComputedStyle(el).fontFamily),
  );
  await expect(page.locator('#mu .mu-feat .mu-k')).toHaveText('last played · 1h ago');
  await expect(page.locator('#mu .mu-feat .mu-art')).toHaveText('Artist 0 · Album 0');
  await expect(page.locator('#mu .mu-feat a.cv')).toHaveAttribute('href', 'https://open.spotify.com/track/t0');
  await expect(rows(page).nth(0).locator('a.cv')).toHaveAttribute('href', 'https://open.spotify.com/track/t1');
  await expect(rows(page).nth(0).locator('.mu-when')).toHaveText('2h');
});

test('Recent music is laid out like Now', async ({ page, isMobile }) => {
  await open(page);
  const style = (sel: string, prop: string) => page.locator(sel).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  for (const prop of ['font-family', 'font-size']) {
    expect(await style('#music .lg-h', prop)).toBe(await style('#now .lg-h', prop));
  }
  expect(await style('#music .lg-note', 'color')).toBe(await style('#now .lg-note', 'color'));
  expect(await style('#music', 'display')).toBe(await style('#now', 'display'));
  if (!isMobile) expect(await style('#music', 'display')).toBe('grid');
});

test("the big song's lines keep their ascenders and descenders", async ({ page }) => {
  await open(page);
  for (const sel of ['.mu-name', '.mu-art']) {
    // A one-line clip on a trimmed line needs room above the capitals and below the baseline.
    const pad = await page.locator(`#mu .mu-feat ${sel}`).evaluate((el) => {
      const s = getComputedStyle(el);
      const em = parseFloat(s.fontSize);
      return { top: parseFloat(s.paddingTop) / em, bottom: parseFloat(s.paddingBottom) / em };
    });
    expect(pad.top).toBeGreaterThanOrEqual(0.24);
    expect(pad.bottom).toBeGreaterThanOrEqual(0.24);
  }
});

const LONG = {
  name: 'A Very Long Song Title (feat. Somebody Else and Another One) - Remastered 2026',
  artist: 'An Artist With A Long Name, Another Artist, A Third Artist',
  album: 'An Album Title That Also Goes On For Quite A While (Deluxe Edition)',
};
const bigName = (page: Page) => page.locator('#mu .mu-feat .mu-name');

test('a long big song stays on one line per field, cut with an ellipsis and its full text as a tooltip', async ({ page }) => {
  await open(page, [track(0, LONG), ...ten().slice(1)]);
  for (const [sel, full] of [['.mu-name', LONG.name], ['.mu-art', `${LONG.artist} · ${LONG.album}`]]) {
    const el = page.locator(`#mu .mu-feat ${sel}`);
    await expect(el).toHaveText(full);
    await expect(el).toHaveAttribute('title', full);
    const s = await el.evaluate((e) => ({ ws: getComputedStyle(e).whiteSpace, to: getComputedStyle(e).textOverflow }));
    expect(s).toEqual({ ws: 'nowrap', to: 'ellipsis' });
  }
  await expect(page.locator('#mu .mu-feat .mu-k')).not.toHaveAttribute('title');
});

test('a title that fits gets no tooltip and never scrolls', async ({ page, isMobile }) => {
  await open(page);
  await expect(bigName(page)).not.toHaveAttribute('title');
  if (!isMobile) await page.locator('#mu .mu-feat').hover();
  else await btn(page, 0).click();
  await page.waitForTimeout(300);
  await expect(bigName(page)).not.toHaveClass(/\brun\b/);
});

test('a long big song keeps its lines on the cover', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones top-align the lines');
  await open(page, [track(0, LONG), ...ten().slice(1)]);
  const cover = (await page.locator('#mu .mu-feat a.cv').boundingBox())!;
  const sp = page.locator('#mu .mu-feat .mu-sp');
  const last = (await sp.boundingBox())!;
  const tails = await sp.evaluate((el) => parseFloat(getComputedStyle(el).marginBottom));
  expect(Math.abs(last.y + last.height + tails - (cover.y + cover.height))).toBeLessThanOrEqual(1);
});

for (const width of [1440, 390]) {
  test(`a long big song shifts nothing as it loads (${width}px)`, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 900, 'one width per project kind');
    await mockApi(page, { recent: [track(0, LONG), ...ten().slice(1)], recentDelay: 1000 });
    await routePreview(page);
    await page.goto('/log/');
    const before = (await page.locator('#music').boundingBox())!.height;
    await expect(rows(page)).toHaveCount(9);
    const after = (await page.locator('#music').boundingBox())!.height;
    expect(Math.abs(after - before)).toBeLessThanOrEqual(4);
  });
}

/** How far the title's text has moved left, in px. */
const shift = (page: Page, sel = '#mu .mu-feat .mu-name') =>
  page.locator(`${sel} .mq-in`).evaluate((el) => -new DOMMatrix(getComputedStyle(el).transform).m41 || 0);

test('hovering a long song scrolls its title to reveal the rest, and leaving stops it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'hover is for a mouse');
  await open(page, [track(0, LONG), ...ten().slice(1)]);
  expect(await shift(page)).toBe(0);
  await page.locator('#mu .mu-feat .mu-k').hover();
  await expect(bigName(page)).toHaveClass(/\brun\b/);
  await expect.poll(() => shift(page), { timeout: 6000 }).toBeGreaterThan(20);
  await page.mouse.move(0, 0);
  await expect(bigName(page)).not.toHaveClass(/\brun\b/);
  expect(await shift(page)).toBe(0);
});

test('it scrolls exactly as far as the hidden part, then back', async ({ page, isMobile }) => {
  test.skip(isMobile, 'hover is for a mouse');
  await open(page, [track(0, LONG), ...ten().slice(1)]);
  await page.locator('#mu .mu-feat .mu-k').hover();
  await expect(bigName(page)).toHaveClass(/\brun\b/);
  const r = await bigName(page).evaluate((el) => {
    const inner = el.querySelector<HTMLElement>('.mq-in')!;
    const hidden = inner.getBoundingClientRect().width - el.clientWidth;
    const anim = inner.getAnimations()[0];
    anim.pause();
    const total = Number(anim.effect!.getComputedTiming().duration);
    const xs: number[] = [];
    for (let t = 0; t <= total; t += total / 200) {
      anim.currentTime = t;
      xs.push(-new DOMMatrix(getComputedStyle(inner).transform).m41 || 0);
    }
    return { hidden, most: Math.max(...xs), first: xs[0], last: xs[xs.length - 1], total };
  });
  expect(Math.abs(r.most - r.hidden)).toBeLessThanOrEqual(1.5);
  expect(r.first).toBe(0);
  expect(r.last).toBeLessThanOrEqual(1);
  // About 45px a second out and twice that back, with a pause at each end.
  expect(r.total).toBeGreaterThan((r.hidden / 45) * 1000);
});

test('keyboard focus in a row scrolls its title', async ({ page, browserName }) => {
  // WebKit on macOS moves focus to buttons with Option-Tab only.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await open(page, [track(0), track(1, LONG), ...ten().slice(2)]);
  const name = rows(page).nth(0).locator('.mu-name');
  await btn(page, 0).focus();
  await page.keyboard.press(tab);
  await expect(btn(page, 1)).toBeFocused();
  await expect(name).toHaveClass(/\brun\b/);
  await page.keyboard.press(tab);
  await page.keyboard.press(tab);
  await page.keyboard.press(tab);
  await expect(name).not.toHaveClass(/\brun\b/);
});

test('a playing song scrolls its title until it pauses', async ({ page }) => {
  await open(page, [track(0), track(1, LONG), ...ten().slice(2)]);
  const name = rows(page).nth(0).locator('.mu-name');
  await btn(page, 1).click();
  await page.mouse.move(0, 0);
  await expect(btn(page, 1)).toHaveClass(/\bplaying\b/);
  await expect(name).toHaveClass(/\brun\b/);
  await btn(page, 1).click();
  await page.mouse.move(0, 0);
  await btn(page, 1).blur();
  await expect(name).not.toHaveClass(/\brun\b/);
});

test('reduced motion: a long title stays still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, [track(0, LONG), ...ten().slice(1)]);
  await btn(page, 0).click();
  await page.waitForTimeout(1500);
  expect(await shift(page)).toBe(0);
});

test('the list loads quietly for screen readers', async ({ page }) => {
  await mockApi(page, { recent: ten(), recentDelay: 800 });
  await page.goto('/log/');
  await expect(mu(page)).toHaveAttribute('aria-busy', 'true');
  await expect(rows(page)).toHaveCount(9);
  await expect(mu(page)).not.toHaveAttribute('aria-live');
  await expect(mu(page)).not.toHaveAttribute('aria-busy');
});

test('no recent plays is announced', async ({ page }) => {
  await mockApi(page, { recent: [] });
  await page.goto('/log/');
  await expect(page.locator('#mu [role="status"]')).toHaveText('no recent plays');
});

test('each Spotify link names its song', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('link', { name: 'Song 3 on Spotify' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Song 0 on Spotify' })).toHaveCount(1);
});

test('a song playing now says so', async ({ page }) => {
  await open(page, [track(0, { nowPlaying: true, playedAt: null }), ...ten().slice(1)]);
  await expect(page.locator('#mu .mu-feat .mu-k')).toHaveText('now playing');
});

test('the big song lines up with its cover on laptops', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones top-align the lines');
  await open(page);
  const cover = (await page.locator('#mu .mu-feat a.cv').boundingBox())!;
  const first = (await page.locator('#mu .mu-feat .mu-k').boundingBox())!;
  const sp = page.locator('#mu .mu-feat .mu-sp');
  const last = (await sp.boundingBox())!;
  // The link's box ends at its baseline (text-box trim); its tails take the margin below it.
  const tails = await sp.evaluate((el) => parseFloat(getComputedStyle(el).marginBottom));
  expect(Math.abs(first.y - cover.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(last.y + last.height + tails - (cover.y + cover.height))).toBeLessThanOrEqual(1);
});

test('play and pause', async ({ page, isMobile }) => {
  await open(page);
  await btn(page, 3).click();
  await expect(btn(page, 3)).toHaveAccessibleName('Pause Song 3');
  await expect(btn(page, 3)).toHaveClass(/\bplaying\b/);
  // Under the pointer it shows pause; away from it, the bars.
  if (!isMobile) await expect(btn(page, 3).locator('.pp-pause')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(btn(page, 3).locator('.pv-bars')).toBeVisible();
  await btn(page, 3).click();
  await expect(btn(page, 3)).toHaveAccessibleName('Play a preview of Song 3');
  await expect(btn(page, 3)).not.toHaveClass(/\bplaying\b/);
});

test('one preview at a time', async ({ page }) => {
  await open(page);
  await btn(page, 2).click();
  await expect(btn(page, 2)).toHaveClass(/\bplaying\b/);
  await btn(page, 5).click();
  await expect(btn(page, 5)).toHaveClass(/\bplaying\b/);
  await expect(page.locator('#mu .pl.playing')).toHaveCount(1);
});

test('no preview: dimmed, and the note at the cursor or beside the button', async ({ page }) => {
  await open(page, [track(0), track(1, { preview: null }), ...ten().slice(2)]);
  await expect(btn(page, 1)).toHaveClass(/\bnone\b/);
  await expect(btn(page, 1)).toHaveCSS('opacity', '0.4');
  await btn(page, 1).click();
  const note = page.locator('.pv-note');
  await expect(note).toHaveClass(/\bon\b/);
  await expect(note).toHaveText('no preview for this song');
  await expect(note).not.toHaveClass(/\bon\b/, { timeout: 4000 });
  await btn(page, 1).focus();
  await page.keyboard.press('Enter');
  await expect(note).toHaveClass(/\bon\b/);
});

test('reduced motion: the bars hold still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await btn(page, 0).click();
  await expect(btn(page, 0)).toHaveAccessibleName('Pause Song 0');
  const bars = btn(page, 0).locator('.pv-bars');
  await page.waitForTimeout(500);
  await expect(bars).not.toHaveClass(/\blive\b/);
  expect(await bars.locator('i').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});

test('the bars follow the music', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', "headless WebKit's Web Audio isn't verified; its fallback is the bounce");
  await open(page);
  await btn(page, 4).click();
  const bars = btn(page, 4).locator('.pv-bars');
  await expect(bars).toHaveClass(/\blive\b/);
  const read = () => bars.locator('i').first().evaluate((el) => (el as HTMLElement).style.transform);
  const first = await read();
  await expect.poll(read, { timeout: 5000 }).not.toBe(first);
});

test('leaving the page stops the preview', async ({ page }) => {
  await open(page);
  await btn(page, 1).click();
  await expect(btn(page, 1)).toHaveAccessibleName('Pause Song 1');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect(btn(page, 1)).toHaveAccessibleName('Play a preview of Song 1');
});

for (const width of [1440, 390]) {
  test(`loading reserves the height, so nothing shifts (${width}px)`, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 900, 'one width per project kind');
    await mockApi(page, { recent: ten(), recentDelay: 1000 });
    await routePreview(page);
    await page.goto('/log/');
    const before = (await page.locator('#music').boundingBox())!.height;
    await expect(rows(page)).toHaveCount(9);
    const after = (await page.locator('#music').boundingBox())!.height;
    expect(Math.abs(after - before)).toBeLessThanOrEqual(4);
  });
}

test('phones: smaller covers, the rows\' Spotify link only for screen readers and the keyboard', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout');
  await open(page);
  expect((await rows(page).nth(0).locator('a.cv').boundingBox())!.width).toBe(52);
  const sp = rows(page).nth(0).locator('.mu-sp');
  expect((await sp.boundingBox())!.width).toBeLessThanOrEqual(1);
  await expect(page.getByRole('link', { name: 'Song 1 on Spotify' })).toHaveCount(1);
  await sp.focus();
  expect((await sp.boundingBox())!.width).toBeGreaterThan(20);
  expect((await page.locator('#mu .mu-feat a.cv').boundingBox())!.width).toBe(104);
});

test('the footer line starts at the play triangles', async ({ page }) => {
  await open(page);
  const foot = page.locator('#music .mu-foot');
  await expect(foot).toContainText('previews are 30-second clips');
  await expect(foot.getByRole('img', { name: 'Spotify' })).toBeVisible();
  const start = await foot.evaluate((el) => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft));
  // Phosphor's play-fill triangle starts 64 units into its 256-unit box.
  const glyph = (await rows(page).nth(0).locator('.pl .pp-play').boundingBox())!;
  expect(Math.abs(start - (glyph.x + (glyph.width * 64) / 256))).toBeLessThanOrEqual(1);
});

test('the log page with the music has no serious or critical axe violations', async ({ page }) => {
  await open(page);
  await expect(rows(page)).toHaveCount(9);
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
  expect(bad).toEqual([]);
});

test('a track with no cover shows the placeholder and no link', async ({ page }) => {
  await open(page, [track(0), track(1, { cover: null, url: '' }), ...ten().slice(2)]);
  const row = rows(page).nth(0);
  await expect(row.locator('.cv-none')).toBeVisible();
  await expect(row.locator('img')).toHaveCount(0);
  await expect(row.locator('a')).toHaveCount(0);
});

test('a song played twice is two rows, and only the pressed one plays', async ({ page }) => {
  const same = track(1);
  await open(page, [track(0), same, { ...same, playedAt: same.playedAt! - 600_000 }, ...ten().slice(3)]);
  await btn(page, 2).click();
  await expect(btn(page, 2)).toHaveClass(/\bplaying\b/);
  await expect(btn(page, 1)).not.toHaveClass(/\bplaying\b/);
});

test('odd and long titles are text, ellipsized, with no sideways scroll at 375px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const long = 'A'.repeat(120);
  await open(page, [track(0), track(1, { name: '<b>x</b> & y' }), track(2, { name: long }), ...ten().slice(3)]);
  await expect(rows(page).nth(0).locator('.mu-name')).toHaveText('<b>x</b> & y');
  await expect(rows(page).nth(0).locator('b')).toHaveCount(0);
  const name = rows(page).nth(1).locator('.mu-name');
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await name.evaluate((el) => getComputedStyle(el).textOverflow)).toBe('ellipsis');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

for (const [label, opts] of [
  ['a failed answer', { recentStatus: 500 }],
  ['an empty answer', { recent: [] as Track[] }],
] as const) {
  test(`${label} shows no recent plays and keeps the footer`, async ({ page }) => {
    const errors = collectErrors(page);
    await mockApi(page, opts);
    await page.goto('/log/');
    await expect(mu(page)).toContainText('no recent plays');
    await expect(page.locator('#music .mu-foot')).toBeVisible();
    // The failed request itself is the only console line a 500 may leave.
    expect(errors.filter((e) => !/\/api\/recent|status of 500/.test(e))).toEqual([]);
  });
}

test('a preview that fails to load turns that row into no preview', async ({ page }) => {
  await page.route(MISSING_URL, (route) => route.fulfill({ status: 404, body: '' }));
  await open(page, [track(0), track(1, { preview: MISSING_URL }), ...ten().slice(2)]);
  await btn(page, 1).click();
  await expect(btn(page, 1)).toHaveClass(/\bnone\b/);
  await expect(page.locator('.pv-note')).toHaveClass(/\bon\b/);
  await btn(page, 2).click();
  await expect(btn(page, 2)).toHaveAccessibleName('Pause Song 2');
});
