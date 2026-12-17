// Runs only for /api/* (run_worker_first in wrangler.jsonc); every other path
// is a static file from dist.
import type { Env } from './env';
import { nowPlaying, recent } from './music';
import { daily } from './reminder';
import { callbackRoute, loginRoute } from './spotify-auth';
import { readVisit, recordVisit } from './visits';

// The only hosts whose visits count. Branch previews share the database, so
// they read the numbers without adding to them.
const PRODUCTION = new Set(['danielwlam.com', 'www.danielwlam.com', 'daniellam.daniel-wingchi-lam.workers.dev']);

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    // _headers doesn't apply to responses the Worker makes.
    headers: { 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

// Bun (the unit tests) has no Cache API; on Cloudflare it is caches.default.
const edgeCache = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;

// One answer per path for 30 s, shared by every visitor.
async function cachedJson(request: Request, path: string, make: () => Promise<unknown>): Promise<Response> {
  const cache = edgeCache();
  const key = new Request(new URL(path, request.url).toString());
  const hit = await cache?.match(key);
  if (hit) return hit;
  const res = json(await make(), 200, { 'Cache-Control': 'public, max-age=30' });
  await cache?.put(key, res.clone());
  return res;
}

async function visitRoute(request: Request, env: Env, now: () => number): Promise<Response> {
  const noStore = { 'Cache-Control': 'no-store' };
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, { ...noStore, Allow: 'POST' });
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  let sameHost = false;
  try {
    sameHost = origin != null && new URL(origin).host === url.host;
  } catch {}
  if (!sameHost) return json({ error: 'forbidden' }, 403, noStore);
  const cf = (request as Request & { cf?: { city?: unknown; country?: unknown } }).cf;
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
  try {
    const counts = PRODUCTION.has(url.hostname) || env.COUNT_ANY_HOST === '1';
    const visit = counts
      ? await recordVisit(env.DB, text(cf?.city), text(cf?.country), now())
      : await readVisit(env.DB);
    return json(visit, 200, noStore);
  } catch {
    return json({ error: 'unavailable' }, 503, noStore);
  }
}

export async function handle(
  request: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/now-playing' && request.method === 'GET') {
    return cachedJson(request, pathname, () => nowPlaying(env, fetcher, now()));
  }
  if (pathname === '/api/recent' && request.method === 'GET') {
    return cachedJson(request, pathname, () => recent(env, fetcher, now()));
  }
  if (pathname === '/api/visit') return visitRoute(request, env, now);
  if (pathname === '/api/spotify/login' && request.method === 'GET') return loginRoute(request, env);
  if (pathname === '/api/spotify/callback' && request.method === 'GET') {
    return callbackRoute(request, env, fetcher, now());
  }
  if (pathname.startsWith('/api/')) return json({ error: 'not found' }, 404);
  return env.ASSETS.fetch(request);
}

export default {
  fetch: (request: Request, env: Env) => handle(request, env),
  // The daily cron (wrangler.jsonc): keeps the Spotify sign-in alive and emails before it runs out.
  scheduled: (_controller: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) => {
    ctx.waitUntil(daily(env, fetch, Date.now()));
  },
};
