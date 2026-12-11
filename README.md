# Daniel Lam

Computer Science, The University of Texas at Austin. BS expected May 2028.

I work where robot learning meets production AI software: research at the RobIn Lab, and AI engineering at Salesforce and Lockheed Martin.

This is my personal website, built as a static Astro site with film-graded city photos in the hero and served by Cloudflare Workers.

## Development

```bash
bun install
bun run dev
```

The local site runs at `http://localhost:4321`. It needs Bun 1.4.2 and Node 22.12 or later, which Astro runs on. Before starting, `dev` and `build` check the content, fetch the Chinese label font, bake the hero photos, give the Shots photos their film look and draw the link preview image.

## Commands

```bash
bun run check      # TypeScript and Astro checks
bun run test       # unit tests
bun run e2e        # browser tests at laptop and phone sizes, in Chromium and WebKit
bun run build      # production build, in dist/
bun run preview    # serves dist/ at http://localhost:4321
bunx lhci autorun  # Lighthouse phone budgets on dist/ (needs Chrome)
```

Without Chrome installed, Lighthouse fails its health check ("Chrome installation not found"). Point it at Playwright's Chromium instead:

```bash
CHROME_PATH="$(bun -e "console.log(require('@playwright/test').chromium.executablePath())")" bunx lhci autorun
```

Content lives in `src/content`, photos in `src/assets`, application code in `src`, and public files in `public`. The build stops on content that breaks a rule: an en or em dash, a photo without alt text or credit, or a photo that still carries metadata. The browser tests need Playwright's browsers once: `bunx playwright install chromium webkit`. GitHub Actions runs all of these on every push.

## Listening feed and visitor count

The site stays static apart from a small Cloudflare Worker (`worker/index.ts`) that answers two routes. Every other path is served straight from `dist/`.

- `GET /api/now-playing` feeds the music line in the hero's bottom right. Spotify reports my plays to [ListenBrainz](https://listenbrainz.org/user/NoYume/), and the Worker asks ListenBrainz what's playing now, or for the latest listen when nothing is. Answers are cached at the edge for 30 seconds, and the page asks again once a minute while it's visible.
- `POST /api/visit` feeds the visitor line in the footer. It keeps one row in a D1 database, `daniellam-visits`: the count and the city and country of the last visit, from Cloudflare's own location data. It sets no cookies and stores no IP addresses. Only the production hosts add to the count; branch previews read it without changing it.

The ListenBrainz username is `LISTEN_BRAINZ_USER` in `wrangler.jsonc`. A ListenBrainz user token goes in the Worker secret `LISTEN_BRAINZ_API_KEY` (in the Cloudflare dashboard, under Settings > Variables and Secrets). Reads work without it; with it, the site gets its own rate limit. The first deploy creates the D1 database, so `wrangler.jsonc` has no database id.

`bun run dev` doesn't run the Worker, so both lines stay hidden there. To try them locally, put the token in a `.env` file (gitignored) as `LISTEN_BRAINZ_API_KEY=...`, then:

```bash
bun run build
bunx wrangler dev --port 8788 --var COUNT_ANY_HOST:1  # http://localhost:8788
```

`COUNT_ANY_HOST:1` lets a local run add to the count, in a local copy of the database.

## Shots photos

The Shots page, at `/shots/`, and the row of photos on the homepage read from `src/content/shots.yaml`: one entry per trip (one per country for now), in the order the page shows them. A photo enters the repo only through the photo script, which turns it upright, caps the long edge at 3000px and removes all metadata, GPS included. Give it a folder with one trip's photos and it prepares every JPEG and PNG in it, in name order, then prints a `photos:` block:

```bash
bun run photo photos/shots/tokyo shots/tokyo  # writes src/assets/shots/tokyo/ and prints the block
```

Paste the block under a new trip entry, fill in each `alt`, then add the trip's `id` (a lowercase slug such as `tokyo`, which becomes its link, `/shots/#tokyo`), `name`, `month` and `note`:

```yaml
- id: tokyo # a lowercase slug; the trip's link is /shots/#tokyo
  name: Tokyo # up to 24 characters
  month: 2026-03
  note: Rain most nights, so the trains did the work. # optional, up to 70 characters
  mine: true # my photos; a photo by someone else gets its own credit
  photos:
    - file: ../assets/shots/tokyo/shinjuku.jpg # the first photo is the cover, shown as a wide band
      alt: Shinjuku street at night in the rain
      focus: 60 # a portrait cover needs it: where the band sits, 0 (top) to 100 (bottom)
      caption: Shinjuku on a rainy night # optional, up to 60 characters
      teaser: true # exactly four photos in all fill the homepage row
    - file: ../assets/shots/tokyo/alley.jpg
      alt: A narrow alley in the rain
      credit: A friend # a photo I didn't take
```

`mine: true` goes on a whole trip or on a single photo; a photo by anyone else takes a `credit` instead.

Each Shots photo picks its film look with `film:` in `shots.yaml`: `classic-chrome`, `eterna` or `classic-neg` (approximations of Fujifilm's film simulations, in `scripts/lib/fuji.ts`), or `none` to show it as shot. A photo without `film:` gets `shotsFilm` from `src/content/site.yaml`. `bun run grade` writes the graded copies to `src/generated/shots/`, and `dev`, `build` and `check` run it first. The originals in `src/assets/shots/` stay untouched, so changing a look is one line.

The same script adds hero photos (`bun run photo <file> hero`, then an entry in `hero.yaml`) and the headshot (`bun run photo <file> people headshot`, then `headshot` in `about.md`). Never put photos in `public/`: files there are served as they are, metadata and all.

## Contact

[danielwlam.com](https://www.danielwlam.com/) · daniel.wingchi.lam@gmail.com · [LinkedIn](https://linkedin.com/in/danielwlam)
