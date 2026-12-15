# Maintenance

These are the recurring jobs that keep the site running, and the fixes for the problems seen so far. For how the parts fit together, see [architecture.md](architecture.md).

## Renew the Spotify sign-in

The Spotify sign-in lasts 6 months. The daily job emails `REMINDER_TO` 14, 7 and 1 days before it runs out. Until it is renewed, the music line keeps working from ListenBrainz.

1. Open `https://www.danielwlam.com/api/spotify/login` and sign in with the Spotify account in `SPOTIFY_USER_ID`.
2. Check that the page says "Signed in." and gives the new end date.

Use the `www.` address. Spotify accepts the callback only there and at `127.0.0.1:8788`.

To read the sign-in's status:

```bash
bunx wrangler d1 execute daniellam-visits --remote \
	--command "SELECT status, datetime(authorized_at/1000, 'unixepoch') AS signed_in, last_error FROM spotify"
```

`status` is `ok`, `expiring` or `broken`. Spotify allows a development-mode app 5 users and needs its owner to keep Premium.

## Run the Worker locally

`bun run dev` serves the site without the Worker, so the music line and the visitor line stay hidden there. To run both:

1. Put the secrets in `.env`, which is gitignored: `SPOTIFY_CLIENT_SECRET=...` and, optionally, `LISTEN_BRAINZ_API_KEY=...`.
2. Build, then start the Worker:

```bash
bun run build
bunx wrangler dev --port 8788 --var COUNT_ANY_HOST:1   # http://localhost:8788
```

`COUNT_ANY_HOST:1` lets a local run add to the count, in a local copy of the database. To sign in to Spotify locally, open `http://127.0.0.1:8788/api/spotify/login`, not `localhost`.

## Run Lighthouse locally

`bunx lhci autorun` checks the phone budgets in `lighthouserc.json` on `dist/`: LCP 2.5 s, CLS 0.1, total blocking time 200 ms, and 20 KB of script. It needs Chrome. Without it, point Lighthouse at Playwright's Chromium:

```bash
CHROME_PATH="$(bun -e "console.log(require('@playwright/test').chromium.executablePath())")" bunx lhci autorun
```

Lighthouse runs each page three times. LCP depends on which hero photo a run draws, and 2.2 s to 2.5 s on the homepage is normal.

## Keep the build under 20 minutes

Workers Builds stops a build after 20 minutes. Making the AVIF copies takes most of a build's time. Astro caches them, and Cloudflare keeps that cache between builds. A build without the cache took 21 minutes before the AVIF effort was lowered to 3 in `astro.config.mjs`. It should now take about 9.

A build has to make many AVIF copies from scratch when one of these happens:

- No build has run for 7 days, so Cloudflare dropped the cache.
- `shotsFilm` or `scripts/lib/fuji.ts` changes, which regrades every Shots photo.
- Many new photos arrive at once.

If a build gets close to the limit, lower `image.service.config.avif.effort` in `astro.config.mjs` to 2. The AVIF files grow by about 3%. A change to the effort doesn't change the image file names, so it keeps the cache.

## When a browser test fails only in CI

CI runs the browser tests on Linux, where WebKit behaves differently from macOS:

- It draws no frames for about 2 seconds while the homepage loads.
- CSS transitions sometimes stop just short of their end.
- It downloads videos marked `preload="none"` along with the page.

To make a test hold up there, give waits after a page load several seconds, and check a class instead of a computed style mid-transition. CI retries a failed test once.

To reproduce a failure on Linux, run the tests in Playwright's Docker image, `mcr.microsoft.com/playwright:v1.63.0-noble`. Match the image's version to `@playwright/test` in `package.json`.

## Update dependencies

1. Run `bun update`, or `bun add <package>@<version>` for one package.
2. Run every CI command: `bun run check`, `bun run test`, `bun run e2e`, `bunx lhci autorun`.
3. Open a pull request. A change to `package.json` or `bun.lock` gets the `needs-review` label and waits for the owner's `approved` label.

If `@playwright/test` changes version, also update the browsers with `bunx playwright install chromium webkit`.
