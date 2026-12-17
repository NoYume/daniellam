# Architecture

danielwlam.com is a static Astro site with one small Cloudflare Worker beside it. The build does the heavy work ahead of time: it checks the content, grades the photos and writes plain HTML, CSS and a few small scripts to `dist/`. The Worker, `daniellam`, serves `dist/` as static assets and answers the `/api/*` routes: the song in the hero, the last 10 plays on the log page, the visitor count in the footer, and Daniel's Spotify sign-in. The browser runs plain TypeScript with no UI framework, under a 20 KB script budget.

The diagram shows what runs where once the site is live.

```mermaid
flowchart LR
    browser([Browser])
    worker[worker/index.ts]
    dist[dist/ static assets]
    d1[(D1: daniellam-visits)]
    spotify[(Spotify Web API)]
    lb[(ListenBrainz API)]
    itunes[(iTunes Search API)]
    oembed[(Spotify oEmbed)]
    apple[(Apple preview audio)]

    browser -->|every page and file| worker
    worker -->|not /api/*| dist
    worker -->|/api/*| d1
    worker --> spotify
    worker --> lb
    worker --> itunes
    worker --> oembed
    browser -->|play button| apple
```

## Components

### Build time

The `bun run build` script runs these steps in order. If any step fails, the build stops, and Cloudflare keeps the last good version live.

```mermaid
flowchart TD
    check[scripts/check-content.ts] --> fonts[scripts/fonts-cjk.ts]
    fonts --> bake[scripts/hero-bake.ts]
    bake --> grade[scripts/shots-grade.ts]
    grade --> og[scripts/og.ts]
    og --> astro[astro build]
    astro --> dist[dist/]
```

- `scripts/check-content.ts` stops the build on content that breaks a rule. The rules are listed in [content.md](content.md#rules-the-build-enforces).
- `scripts/fonts-cjk.ts` downloads Noto Serif TC, cut down to the twelve characters of the Chinese section labels, to `src/generated/fonts/`.
- `scripts/hero-bake.ts` gives each hero photo its night film grade and glow, picks its haze color, and writes the results to `src/generated/hero/` and `src/generated/hero.json`.
- `scripts/shots-grade.ts` writes a graded copy of each Shots photo to `src/generated/shots/`. The originals in `src/assets/shots/` stay untouched.
- `scripts/og.ts` draws the link preview image, `public/og.png`, and `public/apple-touch-icon.png`.
- `astro build` reads the collections defined in `src/content.config.ts`, renders `src/pages/` and makes AVIF and WebP copies of every photo through sharp.

Everything in `src/generated/` is rebuilt from the repo and is gitignored. Each step skips files that haven't changed.

### Browser

- `src/layouts/Base.astro` holds an inline head script that picks the hero photo before the first paint.
- `src/scripts/hero.ts` adds the hero's haze and its parallax on scroll.
- `src/scripts/music.ts` fills the hero's music line from `/api/now-playing` and asks again once a minute while the tab is visible.
- `src/scripts/preview.ts` is the shared preview player for the hero and the log page. It plays one 30-second Apple preview at a time, and `AnalyserNode` drives the four bars from the audio.
- `src/scripts/hero-player.ts` connects the hero's play button and the docked player in the corner to `preview.ts`.
- `src/scripts/log-music.ts` builds the log page's Recent music from `/api/recent`: the latest play large, the other nine as rows, each with a play button on `preview.ts`.
- `src/scripts/marquee.ts` scrolls a title or credit line that doesn't fit its space, while its song is hovered, has keyboard focus or plays. At rest the line ends in an ellipsis, and under reduced motion it never moves.
- `src/scripts/visits.ts` fills the footer's visitor line from `/api/visit`, once per tab.
- `src/scripts/nav.ts` runs the fixed bar and the phone menu.
- `src/scripts/pinned.ts` runs the pinned panels in Research and Experience. `src/scripts/media.ts` loads the research videos, and `src/scripts/lineart.ts` pauses the drawings while they are off screen.
- `src/scripts/penguin.ts` runs the footer penguin. `src/components/Footer.astro` adds its script only when the footer comes near.
- `src/scripts/viewer.ts`, `src/scripts/shots.ts` and `src/scripts/totop.ts` run the Shots page's viewer, its touch color effect and its back-to-top button.

### Worker

- `worker/index.ts` routes the requests. Because `run_worker_first` in `wrangler.jsonc` lists only `/api/*`, every other path goes straight to `dist/`.
- `worker/music.ts` picks the hero's song and the log page's last 10 plays: Spotify first, then ListenBrainz when Spotify fails or nobody is signed in.
- `worker/spotify.ts` reads Daniel's current or last play, and his recently played list, from Spotify's Web API.
- `worker/spotify-auth.ts` runs the sign-in routes and refreshes the access token.
- `worker/spotify-store.ts` owns the `spotify` and `previews` tables.
- `worker/listenbrainz.ts` reads the `LISTEN_BRAINZ_USER` account's playing-now feed and its latest listens. For the log page it gets each listen's cover from Spotify's oEmbed endpoint, since ListenBrainz has none.
- `worker/previews.ts` finds each song's 30-second preview through Apple's iTunes Search API and caches the answer in D1.
- `worker/visits.ts` owns the `visits` table.
- `worker/reminder.ts` runs the daily job.

### Data

The D1 database `daniellam-visits` holds three tables. The Worker creates each one the first time it needs it, so there are no migration files.

| Table | Rows | What it holds |
| --- | --- | --- |
| `visits` | 1 | The visit count, and the city, country and time of the last visit. No IP addresses. |
| `spotify` | 1 | The Spotify sign-in: refresh and access tokens, when Daniel signed in, and its status. |
| `previews` | One per song | The song's Apple preview URL, or none, and when it was checked. |

## Data flows

### The song in the hero

```mermaid
sequenceDiagram
    participant B as Browser (music.ts)
    participant W as worker/index.ts
    participant D as D1
    participant S as Spotify Web API
    participant L as ListenBrainz API
    participant I as iTunes Search API

    B->>W: GET /api/now-playing
    W->>W: edge cache, 30 seconds
    W->>D: read the spotify row
    W->>S: current or last play
    alt Spotify fails or nobody is signed in
        W->>L: playing-now, then the latest listen
    end
    W->>D: look up the song in previews
    opt not cached yet
        W->>I: search the artist and title
        W->>D: store the preview URL or none
    end
    W-->>B: the track, with its preview URL or null
```

When the visitor presses play, `preview.ts` loads the preview straight from Apple. Apple sends CORS headers, so Web Audio can read the audio and move the bars. A song without a preview gets a dimmed button and the note "no preview for this song".

### The log page's recent music

```mermaid
sequenceDiagram
    participant B as Browser (log-music.ts)
    participant W as worker/index.ts
    participant D as D1
    participant S as Spotify Web API
    participant L as ListenBrainz API
    participant O as Spotify oEmbed
    participant I as iTunes Search API

    B->>W: GET /api/recent
    W->>W: edge cache, 30 seconds
    W->>D: read the spotify row
    W->>S: the current play, then recently-played (10)
    alt Spotify fails or nobody is signed in
        W->>L: the last 10 listens
        W->>O: each listen's cover
    end
    W->>D: look up each song in previews
    opt not cached yet
        W->>I: search the artist and title
        W->>D: store the preview URL or none
    end
    W-->>B: up to 10 tracks, each with its preview URL or null
```

While the list loads, the section keeps the height of 10 plays, so nothing below it moves. If the request fails or returns no plays, it shows "no recent plays". Each row's play button uses the same `preview.ts` player as the hero, so starting one preview stops any other.

### The visitor count

1. `visits.ts` sends `POST /api/visit` once per tab, and keeps the answer in `sessionStorage`.
2. The Worker refuses a request whose `Origin` isn't the same host.
3. On the three production hosts, the Worker adds 1 to the count and stores Cloudflare's city and country for the visit. On branch previews it only reads the count.

### The Spotify sign-in

1. Daniel opens `https://www.danielwlam.com/api/spotify/login`, which sends him to Spotify.
2. Spotify sends him back to `/api/spotify/callback`. The Worker accepts only the account in `SPOTIFY_USER_ID` and stores its tokens in the `spotify` table.
3. The access token lasts an hour, and `spotify-auth.ts` refreshes it when a request needs it.
4. A sign-in lasts 6 months, which the code counts as 180 days. The daily job (cron `0 14 * * *`, in UTC) refreshes the token and emails `REMINDER_TO` at 14, 7 and 1 days left. It also emails when the sign-in breaks, or after 3 days of failed refreshes.

Until Daniel signs in again, the music line keeps working from ListenBrainz.

## Where to make common changes

| Change | Where |
| --- | --- |
| Text, entries and photos | `src/content/`, see [content.md](content.md) |
| A section's layout or style | `src/components/<Section>.astro` |
| The Now lists on the log page | `src/content/now.yaml`, see [content.md](content.md#update-the-now-lists) |
| Colors, fonts and spacing | `src/styles/tokens.css`, `src/styles/base.css` |
| An Experience drawing | `src/lib/art/<key>.ts`, with the key in `src/lib/lineart-keys.ts` |
| A new page | `src/pages/` |
| A new API route | `worker/index.ts` |
| A Worker setting or binding | `wrangler.jsonc`, see [deployment.md](deployment.md#configuration) |
| Security headers and caching of static files | `public/_headers` |
| Performance budgets | `lighthouserc.json` |
