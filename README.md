# Daniel Lam

Source for [danielwlam.com](https://www.danielwlam.com/), my personal site: research, experience, projects and travel photos, with the song I last played in the hero.

## Docs

- [Architecture](docs/architecture.md): how the build, the browser scripts and the Worker fit together, with diagrams.
- [Deployment](docs/deployment.md): how a change reaches production, the Cloudflare settings, and every variable and secret.
- [Editing content](docs/content.md): adding photos, trips and entries, and the rules the build enforces.
- [Maintenance](docs/maintenance.md): renewing the Spotify sign-in, running the Worker locally, the build time limit and CI-only test failures.
- [Research](docs/research/): the design and stack research behind the site.

## Workspace

Use Bun 1.4.2 and Node 22.12 or later. Install from the repository root.

```bash
bun install
bun run dev        # local site at http://localhost:4321
bun run build      # production build in dist/
bun run check      # TypeScript and Astro checks
bun run test       # unit tests
bun run e2e        # browser tests in Chromium and WebKit
bunx lhci autorun  # Lighthouse budgets on dist/ (needs Chrome)
```

Content lives in `src/content`, images in `src/assets` and the Worker in `worker/`. Shots trips and their film looks are set in `src/content/shots.yaml`. Photos enter the repo only through `bun run photo`, which strips their metadata, so never put them in `public/`. The build stops on content that breaks a rule, such as missing alt text or an en dash. See [Editing content](docs/content.md).

## Deployment

Cloudflare Workers serves the site as static files, plus a small Worker for `/api/now-playing` and `/api/recent` (the hero's song and the log page's last 10 plays, from Spotify with ListenBrainz as a fallback) and `/api/visit` (the visitor count, in D1). Changes reach `dev` through pull requests, each with its own preview, and `main` deploys to production. CI runs the checks above on every push. See [Deployment](docs/deployment.md).

## Contact

[danielwlam.com](https://www.danielwlam.com/) · daniel.wingchi.lam@gmail.com · [LinkedIn](https://linkedin.com/in/danielwlam)
