# Editing content

Every word and photo on the site comes from `src/content/`. Each file has a schema in `src/content.config.ts`, and the build stops on an entry that doesn't match it. After an edit, run `bun run dev` and check the page at `http://localhost:4321`.

| File | What it fills |
| --- | --- |
| `site.yaml` | Name, education line, contact links, section subtitles, the default film look for Shots photos |
| `about.md` | About: the lead sentence, the bio and the headshot |
| `recent.yaml` | The Recent list under About, newest first |
| `research/*.md` | One Research entry per file. The order comes from `order`. |
| `experience/*.md` | One Experience entry per file. The order comes from `order`. |
| `projects.yaml` | Projects, newest first |
| `hero.yaml` | The hero photos. Each visit picks one at random. |
| `shots.yaml` | The Shots page and the photo row on the homepage, one entry per trip |
| `now.yaml` | The log page's Now lists: working on, learning and interests |

The résumé link expects the PDF at `public/daniel-lam-resume.pdf`. To update it, replace that file.

## Add photos

Photos enter the repo only through `bun run photo`. The script turns each photo upright, caps the long edge at 3000 px and removes all metadata, GPS included.

Never put photos in `public/`. Files there are served as they are, metadata and all.

| Photo | Command | Then |
| --- | --- | --- |
| A Shots trip | `bun run photo photos/shots/tokyo shots/tokyo` | Paste the printed `photos:` block into `shots.yaml`. |
| A hero photo | `bun run photo <file> hero <name>` | Add an entry to `hero.yaml`. |
| The headshot | `bun run photo <file> people headshot` | Set `headshot` in `about.md`. |
| A research photo | `bun run photo <file> research <name>` | Set `media.image` in the entry. |

Keep the originals in `photos/`, which is gitignored.

## Add a Shots trip

1. Put the trip's photos in one folder, in the order you want them shown.
2. Run `bun run photo photos/shots/<trip> shots/<trip>`. It writes the photos to `src/assets/shots/<trip>/` and prints a `photos:` block.
3. Paste the block under a new entry in `src/content/shots.yaml`, in the position the trip should take on the page.
4. Fill in each `alt`, then the trip's fields:

```yaml
- id: tokyo # a lowercase slug; the trip's link is /shots/#tokyo
  name: Tokyo # up to 24 characters
  month: 2026-03 # the last month of the trip
  since: 2026-01 # optional: the first month, for a trip over several months
  note: Rain most nights, so the trains did the work. # optional, up to 70 characters
  mine: true # Daniel's photos; a photo by someone else takes a credit instead
  photos:
    - file: ../assets/shots/tokyo/shinjuku.jpg # the first photo is the cover
      alt: Shinjuku street at night in the rain
      focus: 60 # portrait covers: where the band sits, 0 (top) to 100 (bottom)
      caption: Shinjuku on a rainy night # optional, up to 60 characters
      teaser: true # also shown in the homepage row
      film: eterna # optional: this photo's look, over shotsFilm
    - file: ../assets/shots/tokyo/alley.jpg
      alt: A narrow alley in the rain
      credit: A friend
```

### Change a photo's film look

Set `film:` on the photo to `classic-chrome`, `eterna`, `classic-neg` or `none`. A photo without `film:` gets `shotsFilm` from `site.yaml`. The looks are approximations of Fujifilm's film simulations, defined in `scripts/lib/fuji.ts`.

`bun run grade` regrades only the photos whose look changed, and `dev`, `build` and `check` run it first. Each regraded photo also needs new AVIF and WebP copies on Cloudflare. A change to `shotsFilm` or to `scripts/lib/fuji.ts` regrades every photo and makes for a slow build. See [Keep the build under 20 minutes](maintenance.md#keep-the-build-under-20-minutes).

## Add a hero photo

Hero photos are wide night cityscapes. Each one gets the night film grade during the build.

```yaml
- id: tokyo-minato
  file: ../assets/hero/tokyo-minato.jpg
  place: Minato, Tokyo
  photographer: Jane Doe # required, shown in the hero's credit
  source: https://unsplash.com/photos/... # optional: the credit links here
  alt: Tokyo towers at night
  focusX: 40 # optional: 0 (left) to 100 (right), where narrow screens center the photo
```

The first photo is also the link preview's background. If it changes, update `tests/e2e/fixtures.ts`, which the browser tests read.

## Add a Research entry

Add a Markdown file to `src/content/research/`. Its front matter needs `order`, `tag`, `kind`, `title`, `summary` and one kind of `media`:

```yaml
media:
  video: /videos/damage-hud.mp4 # a file in public/videos/
  poster: ../../assets/research/damage-hud.jpg
  caption: 'Damage-aware data collection. Video: RobIn Lab'
```

A `media` block can also hold an `image` with `alt` and `caption`, or a line-art drawing as `art` with `caption`. Add `publication` to list the entry under Publications, and `authors` with `me: true` on Daniel's name to underline it. Keep each video small: H.264 with faststart.

## Add an Experience entry

Add a Markdown file to `src/content/experience/` with `order`, `company`, `role`, `dates`, `place`, `summary`, two or three `bullets`, and `art`. The `art` value names one of the drawings in `src/lib/lineart-keys.ts`: `voice`, `hud`, `pour`, `vla`, `rooftops` or `boat`. A new drawing goes in `src/lib/art/`, with its key added to that list.

## Add a project

Add an entry at the top of `src/content/projects.yaml`. `years` takes `2025`, `2025-2026` or `2025-now`, and `code` is required. The list must stay newest first, and the build checks the order.

## Update the Now lists

The Now lists at the top of `/log/` come from `src/content/now.yaml`:

```yaml
now:
  updated: '2026-12-15'
  working:
    - Buoy detection for RoboBoat 2027 with [Texas Marine Robotics](https://texasmarinerobotics.com/)
  learning:
    - Using agents to build physical AI
  interests:
    - Listening to K-R&B and East Asian indie
```

- Each list needs at least one line, and a line can't be empty. A `-` with nothing after it stops the build.
- A line can hold links written as `[text](https://...)`, and nothing else from Markdown. Put the link on a proper noun, such as a lab, a team or a project's name.
- Change `updated` whenever the lines change, and keep the quotes around the date. Without them, the build reads it as a date instead of text and stops.

The Recent music below the lists fills itself from Spotify, so it has nothing to edit.

## Rules the build enforces

`scripts/check-content.ts` runs before every build, and any problem stops the build:

1. Hyphens only. No en or em dashes in content or in component copy, as characters or as HTML entities.
2. Every content file parses.
3. Every hero photo has alt text and a credit.
4. Every line-art key names a drawing that exists.
5. No photo carries metadata.
6. Projects are listed newest first. `now` counts as the newest.
7. Every Shots trip has a slug `id` and a month. Every photo has alt text and a credit or `mine`. Names, notes and captions stay within their lengths. Exactly four photos are teasers, and every cover is landscape or has a `focus`.

To run the checks without a full build, use `bun run check:content`.
