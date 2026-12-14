// Daniel's Spotify sign-in: /api/spotify/login sends him to Spotify, and
// /api/spotify/callback stores the tokens for his account only. Visitors never
// touch these routes, and the state cookie lives only during his sign-in.
import type { Env } from './env';
import { markBroken, noteFailure, readSpotify, saveRefresh, saveSignIn, type SpotifyRow } from './spotify-store';

/** How long a sign-in lasts. Spotify says 6 months; reading it as 180 days warns early, never late. */
export const SIGN_IN_DAYS = 180;
const DAY = 86_400_000;
const SCOPES = 'user-read-recently-played user-read-currently-playing';
const WWW_LOGIN = 'https://www.danielwlam.com/api/spotify/login';
// The only hosts whose callback is registered with Spotify.
const SIGN_IN_HOSTS = new Set(['www.danielwlam.com', '127.0.0.1:8788']);
const COOKIE = 'spotify_state';
const COOKIE_ATTRS = 'HttpOnly; Secure; SameSite=Lax; Path=/api/spotify/';

export const expiresOn = (authorizedAt: number): number => authorizedAt + SIGN_IN_DAYS * DAY;

/** "June 12, 2027", in Austin's time. */
export const longDate = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' });

export function tokenRequest(env: Env, fetcher: typeof fetch, body: URLSearchParams): Promise<Response> {
  return fetcher('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET ?? ''}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });
}

function page(text: string, status: number, headers: Record<string, string> = {}): Response {
  const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Spotify sign-in</title><p>${text}</p>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

const redirectUri = (url: URL) => `${url.origin}/api/spotify/callback`;

export function loginRoute(request: Request, env: Env): Response {
  const url = new URL(request.url);
  if (!SIGN_IN_HOSTS.has(url.host)) {
    return new Response(null, { status: 302, headers: { Location: WWW_LOGIN, 'Cache-Control': 'no-store' } });
  }
  const state = crypto.randomUUID();
  const to = new URL('https://accounts.spotify.com/authorize');
  to.search = new URLSearchParams({
    response_type: 'code',
    client_id: env.SPOTIFY_CLIENT_ID,
    scope: SCOPES,
    redirect_uri: redirectUri(url),
    state,
  }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      Location: to.toString(),
      'Set-Cookie': `${COOKIE}=${state}; ${COOKIE_ATTRS}; Max-Age=600`,
      'Cache-Control': 'no-store',
    },
  });
}

function cookieState(request: Request): string | null {
  const m = (request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)spotify_state=([^;]+)/);
  return m ? m[1] : null;
}

export async function callbackRoute(request: Request, env: Env, fetcher: typeof fetch, now: number): Promise<Response> {
  const url = new URL(request.url);
  const clear = { 'Set-Cookie': `${COOKIE}=; ${COOKIE_ATTRS}; Max-Age=0` };
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = cookieState(request);
  if (url.searchParams.has('error') || !code || !state || !expected || state !== expected) {
    return page(`This sign-in didn't finish, so nothing was saved. <a href="/api/spotify/login">Please start again</a>.`, 400, clear);
  }

  const tokenRes = await tokenRequest(
    env,
    fetcher,
    new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(url) }),
  );
  if (!tokenRes.ok) return page(`Spotify refused the sign-in (${tokenRes.status}). Nothing was saved.`, 502, clear);
  const t = (await tokenRes.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!t.access_token || !t.refresh_token) return page('Spotify sent no tokens. Nothing was saved.', 502, clear);

  const meRes = await fetcher('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${t.access_token}` } });
  const me = meRes.ok ? ((await meRes.json()) as { id?: unknown }) : {};
  if (me.id !== env.SPOTIFY_USER_ID) return page("That's not this site's account. Nothing was saved.", 403, clear);

  await saveSignIn(
    env.DB,
    {
      refresh_token: t.refresh_token,
      access_token: t.access_token,
      access_expires: now + (t.expires_in ?? 3600) * 1000,
      user_id: env.SPOTIFY_USER_ID,
    },
    now,
  );
  return page(`Signed in. Spotify runs out on ${longDate(expiresOn(now))}.`, 200, clear);
}

export type RefreshResult = { ok: true; token: string } | { ok: false; kind: 'revoked' | 'transient'; error: string };

/**
 * Trades the refresh token for a new access token and saves it. Only
 * invalid_grant means the sign-in is gone; anything else (a network error, a
 * 5xx, a 429, another 4xx) is recorded as passing, and the daily job emails
 * if it lasts 3 days.
 */
export async function refreshAccess(env: Env, fetcher: typeof fetch, row: SpotifyRow, now: number): Promise<RefreshResult> {
  let res: Response;
  try {
    res = await tokenRequest(env, fetcher, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: row.refresh_token }));
  } catch (e) {
    const error = `refresh failed: ${e instanceof Error ? e.message : String(e)}`;
    await noteFailure(env.DB, error, now);
    return { ok: false, kind: 'transient', error };
  }
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (res.ok && body.access_token) {
    await saveRefresh(env.DB, {
      access_token: body.access_token,
      access_expires: now + (body.expires_in ?? 3600) * 1000,
      refresh_token: body.refresh_token,
    });
    return { ok: true, token: body.access_token };
  }
  const error = `refresh ${res.status}${body.error ? ` ${body.error}` : ''}`;
  if (body.error === 'invalid_grant') {
    // Another request may have refreshed first and stored a newer pair; the
    // broken write only lands while the token sent is still the stored one.
    await markBroken(env.DB, row.refresh_token, error, now);
    const after = await readSpotify(env.DB);
    if (after && after.refresh_token !== row.refresh_token) return { ok: true, token: after.access_token };
    return { ok: false, kind: 'revoked', error };
  }
  await noteFailure(env.DB, error, now);
  return { ok: false, kind: 'transient', error };
}

/** A usable access token, or null when there's no sign-in, it's broken, or D1 fails. */
export async function accessToken(env: Env, fetcher: typeof fetch, now: number): Promise<string | null> {
  try {
    const row = await readSpotify(env.DB);
    if (!row || row.status === 'broken') return null;
    if (row.access_expires - now > 60_000) return row.access_token;
    const r = await refreshAccess(env, fetcher, row, now);
    return r.ok ? r.token : null;
  } catch {
    return null;
  }
}
