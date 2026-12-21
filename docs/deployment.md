# Deployment

The Cloudflare Worker `daniellam` serves the site. Cloudflare Workers Builds builds every branch pushed to GitHub. `main` deploys to production, and every other branch gets its own preview address. Changes reach `main` in two steps: a pull request into `dev`, then Daniel merges `dev` into `main`.

## How a change reaches production

```mermaid
flowchart LR
    branch[feature branch] -->|pull request| checks{test, review, risk-gate}
    checks -->|all pass, threads resolved| dev[dev]
    dev -->|Daniel merges| main[main]
    main -->|Workers Builds| prod[(production)]
    branch -->|every push| preview[(branch preview)]
```

1. Branch from `dev` and push. Workers Builds posts a preview address on the commit.
2. Open a pull request into `dev`. Three workflows check it, and all of their checks must pass:
   - `test` (`.github/workflows/ci.yml`) runs `bun run check`, `bun run test`, `bun run e2e` and `bunx lhci autorun`.
   - `review` (`.github/workflows/review.yml`) has Claude review the diff by the rules in `REVIEW.md` on `main`. GitHub runs the workflow from `main`, so a pull request can't change its own review. Each Important finding gets an inline thread, and the app `code-review-penguin` reports the result as a second check, `review verdict`.
   - `risk-gate` (`.github/workflows/risk-gate.yml`) holds a flagged pull request until the owner signs off, with `/signoff-agent-pr <n>` in Claude Code or the `approved` label on GitHub.
3. Fix each finding, or reply in its thread with a reason. A push starts the next review, and after a reply with no push you rerun it with `gh run rerun <id>`. The review resolves the threads it closes, and the `dev` ruleset requires every thread resolved.
4. Merge with rebase. `dev` accepts only rebase merges, and auto-merge (`gh pr merge <n> --auto --rebase`) waits for the checks.
5. Daniel merges `dev` into `main`. Workers Builds then deploys production.

The risk gate flags a pull request that touches CI, dependencies, build, deploy or test config, deletes tests, changes more than 100 files, or changes more than 2,000 lines with lockfiles left out. When none of those rules flags it, a classifier reads the diff and flags a sensitive change, such as one to login, user data or credentials. The gate also flags a pull request that carries the `needs-review` label or targets `main`, and every pull request while auto-merge is paused for the repo. A flagged pull request gets the `awaiting-owner` label and a comment that lists the reasons.

A pull request into `dev` also needs two sections in its description, `## Verification` with a `Level:` line and `## How to undo`. Without them the gate blocks it until the author adds them.

A sign-off covers the files the owner saw. It stays through a rebase and through a push whose changed files flag nothing. A push that brings a new flag drops it, and the owner signs off again.

## Hosts

| Host | Serves |
| --- | --- |
| `www.danielwlam.com` | Production. Canonical links and the sitemap use this address. |
| `danielwlam.com` | Production |
| `daniellam.daniel-wingchi-lam.workers.dev` | Production |
| `<branch>-daniellam.daniel-wingchi-lam.workers.dev` | A branch preview |

Only the production hosts add to the visitor count. Previews share the same D1 database and read the count without changing it.

## Cloudflare build settings

These live in the Cloudflare dashboard, under the Worker's **Settings > Build**.

| Setting | Value |
| --- | --- |
| Build command | `bun run build` |
| Deploy command (`main`) | `bunx wrangler deploy` |
| Deploy command (other branches) | `bunx wrangler versions upload` |
| Build variable `BUN_VERSION` | `1.4.2` |
| Build variable `SITE_URL` | `https://www.danielwlam.com`. The build stops without it. |

A build can't run longer than 20 minutes. Build caching keeps Astro's image cache, so a normal build takes about 2 minutes. A build without the cache can take about 9 minutes. See [Keep the build under 20 minutes](maintenance.md#keep-the-build-under-20-minutes).

## Configuration

The Worker reads these settings. A build variable is read once, during the build. A runtime setting is read by the running Worker.

| Name | Kind | Where it is set | What it does |
| --- | --- | --- | --- |
| `LISTEN_BRAINZ_USER` | Runtime var | `wrangler.jsonc` | The ListenBrainz account for the fallback feed |
| `SPOTIFY_CLIENT_ID` | Runtime var | `wrangler.jsonc` | The Spotify app. It is public in every sign-in link. |
| `SPOTIFY_USER_ID` | Runtime var | `wrangler.jsonc` | The only Spotify account the sign-in accepts |
| `REMINDER_TO` | Runtime var | `wrangler.jsonc` | Where the daily job's emails go |
| `SPOTIFY_CLIENT_SECRET` | Runtime secret | Dashboard, **Settings > Variables and Secrets** | The Spotify app's secret |
| `LISTEN_BRAINZ_API_KEY` | Runtime secret | Dashboard, **Settings > Variables and Secrets** | Optional. Gives the site its own ListenBrainz rate limit. |
| `DB` | D1 binding | `wrangler.jsonc` | The `daniellam-visits` database |
| `EMAIL` | Email binding | `wrangler.jsonc` | Sends only to the verified Email Routing address |
| `ASSETS` | Assets binding | `wrangler.jsonc` | The files in `dist/` |

Keep every plain var in `wrangler.jsonc`. When the file has a `vars` block, each deploy replaces the plain vars set in the dashboard. Secrets survive deploys.

`wrangler.jsonc` has no `database_id`. Wrangler created the database on the first deploy and reuses the bound one after that.

The `review` workflow needs the GitHub secret `CLAUDE_CODE_OAUTH_TOKEN`, made with `claude setup-token`.

## Scheduled job and email

The cron trigger `0 14 * * *` runs `worker/reminder.ts` once a day at 14:00 UTC. The job refreshes the Spotify sign-in and records its status. It sends at most one email in 23 hours, from `site@danielwlam.com` to `REMINDER_TO`, through Cloudflare Email Routing. Email Routing must stay on for `danielwlam.com`, and the destination address must stay verified.

## Check a deploy

Run these after a production deploy:

```bash
curl -s https://www.danielwlam.com/api/now-playing    # {"track":{...}} or {"track":null}
curl -s https://www.danielwlam.com/api/recent         # {"tracks":[...]}, up to 10
curl -s -o /dev/null -w '%{http_code}\n' https://www.danielwlam.com/shots/   # 200
curl -s https://www.danielwlam.com/ | grep -o '<link rel="canonical"[^>]*>'
```

`/api/now-playing` and `/api/recent` answer from the edge cache for 30 seconds, so a change to the feed can take that long to show.
