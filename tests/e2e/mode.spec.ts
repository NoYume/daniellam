import { expect, test, type Page } from '@playwright/test';

// The site is dark only (2026-12-08): no light mode, no theme button.
const DARK_BG = 'rgb(14, 15, 17)';

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`with a ${scheme} system setting`, () => {
    test.use({ colorScheme: scheme });

    test(`a ${scheme} system setting gets the dark page`, async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expect(page.locator('html')).toHaveCSS('background-color', DARK_BG);
      await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    });
  });
}

test('an old saved light choice is ignored', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mode', 'light'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveCSS('background-color', DARK_BG);
});

test('there is no theme button', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.bar-links a')).toHaveCount(6);
  await expect(page.locator('.bar button')).toHaveCount(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'light' });

  test('without JavaScript a light system still gets the dark page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveCSS('background-color', DARK_BG);
  });
});

test('fonts are self-hosted', async ({ page, baseURL }) => {
  const fonts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font' || /fonts\.googleapis\.com|fonts\.gstatic\.com|fontshare\.com/.test(request.url())) {
      fonts.push(request.url());
    }
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(fonts.length).toBeGreaterThan(0);
  expect(fonts.filter((url) => !url.startsWith(`${baseURL}/`))).toEqual([]);
});

test.describe('loading in dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('the first frame is already dark, with no fade from white', async ({ page }) => {
    await page.addInitScript(() => {
      requestAnimationFrame(() => {
        const style = getComputedStyle(document.documentElement);
        (window as unknown as { __first: string[] }).__first = [style.backgroundColor, style.color];
      });
    });
    await page.goto('/');
    expect(await page.evaluate(() => (window as unknown as { __first: string[] }).__first)).toEqual(['rgb(14, 15, 17)', 'rgb(240, 241, 242)']);
  });

  test('links and buttons start in their final colors', async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () =>
        requestAnimationFrame(() => {
          const link = document.querySelector('.bar-links a')!;
          (window as unknown as { __link: string }).__link = getComputedStyle(link).color;
        }),
      );
    });
    await page.goto('/nope');
    const first = await page.waitForFunction(() => (window as unknown as { __link?: string }).__link);
    expect(await first.jsonValue()).toBe('rgb(201, 204, 209)');
  });
});

// Spec 6.1 as plain values.
const TOKENS = {
  dark: {
    '--bg': '#0e0f11', '--surface': '#15171a', '--stripe': '#181a1e', '--line': '#24272b', '--line-2': '#30343a',
    '--text': '#f0f1f2', '--text-2': '#c9ccd1', '--muted': '#979ba2', '--faint': '#6a6e75', '--hi': '#f5f6f7',
    '--acc': '#8faad0', '--g1': '#3e5779', '--g2': '#6f8fba', '--g3': '#afc4e0',
    '--pg-body': '#8a9099', '--pg-belly': '#f0f1f2', '--pg-beak': '#b9ae9c',
  },
};

async function tokens(page: Page): Promise<Record<string, string>> {
  return page.evaluate((names) => {
    const style = getComputedStyle(document.documentElement);
    // The CSS minifier may shorten #ffffff to #fff.
    const long = (value: string) => value.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, '#$1$1$2$2$3$3');
    return Object.fromEntries(names.map((name) => [name, long(style.getPropertyValue(name).trim().toLowerCase())]));
  }, Object.keys(TOKENS.dark));
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`tokens with a ${scheme} system setting`, () => {
    test.use({ colorScheme: scheme });

    test(`a ${scheme} system gets the dark tokens`, async ({ page }) => {
      await page.goto('/');
      expect(await tokens(page)).toEqual(TOKENS.dark);
    });
  });

  test.describe(`tokens without JavaScript, with a ${scheme} system setting`, () => {
    test.use({ javaScriptEnabled: false, colorScheme: scheme });

    test(`without JavaScript a ${scheme} system gets the dark tokens`, async ({ page }) => {
      await page.goto('/');
      expect(await tokens(page)).toEqual(TOKENS.dark);
    });
  });
}
