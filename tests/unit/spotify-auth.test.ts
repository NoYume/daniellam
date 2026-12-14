import { describe, expect, test } from 'bun:test';
import { handle } from '../../worker/index';
import type { Env } from '../../worker/env';
import { readSpotify, saveSignIn, updateSpotify } from '../../worker/spotify-store';
import { fakeD1 } from './fake-d1';

const NOW = Date.UTC(2026, 11, 14, 12);
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const ME_URL = 'https://api.spotify.com/v1/me';

function makeEnv(over: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response('asset') },
    DB: fakeD1(),
    LISTEN_BRAINZ_USER: 'NoYume',
    SPOTIFY_CLIENT_ID: 'cid',
    SPOTIFY_CLIENT_SECRET: 'secret',
    SPOTIFY_USER_ID: 'd_majoryt',
    REMINDER_TO: 'me@example.com',
    ...over,
  };
}

type Call = { url: string; init?: RequestInit };
// Spotify's token endpoint and /v1/me, answering for the account `id`.
function spotify(id = 'd_majoryt') {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === TOKEN_URL) {
      return Response.json({ access_token: 'at1', token_type: 'Bearer', expires_in: 3600, refresh_token: 'rt1' });
    }
    if (url === ME_URL) return Response.json({ id });
    return new Response('unexpected', { status: 500 });
  }) as typeof fetch;
  return { fn, calls };
}

const at = (host: string, path: string, cookie?: string) =>
  new Request(`${host}${path}`, cookie ? { headers: { Cookie: cookie } } : {});
const WWW = 'https://www.danielwlam.com';
const callback = (q: string, cookie?: string) => at(WWW, `/api/spotify/callback${q}`, cookie);

describe('GET /api/spotify/login', () => {
  test('on www redirects to Spotify with both scopes, the www redirect URI and a state that matches the cookie', async () => {
    const res = await handle(at(WWW, '/api/spotify/login'), makeEnv());
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(loc.searchParams.get('response_type')).toBe('code');
    expect(loc.searchParams.get('client_id')).toBe('cid');
    expect(loc.searchParams.get('scope')).toBe('user-read-recently-played user-read-currently-playing');
    expect(loc.searchParams.get('redirect_uri')).toBe('https://www.danielwlam.com/api/spotify/callback');
    const state = loc.searchParams.get('state');
    expect(state).toBeTruthy();
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toContain(`spotify_state=${state}`);
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/api/spotify/', 'Max-Age=600']) {
      expect(cookie).toContain(part);
    }
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('on 127.0.0.1:8788 uses the loopback redirect URI', async () => {
    const res = await handle(at('http://127.0.0.1:8788', '/api/spotify/login'), makeEnv());
    const loc = new URL(res.headers.get('location')!);
    expect(loc.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:8788/api/spotify/callback');
  });

  test('on the apex, workers.dev and a preview host redirects to www login', async () => {
    for (const host of [
      'https://danielwlam.com',
      'https://daniellam.daniel-wingchi-lam.workers.dev',
      'https://abc123-daniellam.daniel-wingchi-lam.workers.dev',
    ]) {
      const res = await handle(at(host, '/api/spotify/login'), makeEnv());
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('https://www.danielwlam.com/api/spotify/login');
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });
});

describe('GET /api/spotify/callback', () => {
  test('with the right state and account stores the tokens and names the expiry date', async () => {
    const env = makeEnv();
    const s = spotify();
    const res = await handle(callback('?code=abc&state=s1', 'spotify_state=s1'), env, s.fn, () => NOW);
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain('Signed in. Spotify runs out on June 12, 2027.');
    expect(page).not.toContain('at1');
    expect(page).not.toContain('rt1');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');

    const token = s.calls[0];
    expect(token.url).toBe(TOKEN_URL);
    expect(new Headers(token.init?.headers).get('authorization')).toBe(`Basic ${btoa('cid:secret')}`);
    const body = new URLSearchParams(String(token.init?.body));
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('abc');
    expect(body.get('redirect_uri')).toBe('https://www.danielwlam.com/api/spotify/callback');
    expect(new Headers(s.calls[1].init?.headers).get('authorization')).toBe('Bearer at1');

    expect(await readSpotify(env.DB)).toEqual({
      refresh_token: 'rt1',
      access_token: 'at1',
      access_expires: NOW + 3600_000,
      authorized_at: NOW,
      user_id: 'd_majoryt',
      status: 'ok',
      last_error: null,
      last_emailed_at: null,
      broken_at: null,
      failing_since: null,
    });
  });

  test('for another account stores nothing', async () => {
    const env = makeEnv();
    const res = await handle(callback('?code=abc&state=s1', 'spotify_state=s1'), env, spotify('someone').fn, () => NOW);
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("not this site's account");
    expect(await readSpotify(env.DB)).toBeNull();
  });

  test('with a missing or wrong state, or ?error=access_denied, stores nothing and asks to start again', async () => {
    const cases = [
      callback('?code=abc&state=s1'),
      callback('?code=abc&state=s1', 'spotify_state=other'),
      callback('?code=abc', 'spotify_state=s1'),
      callback('?error=access_denied&state=s1', 'spotify_state=s1'),
    ];
    for (const req of cases) {
      const env = makeEnv();
      const s = spotify();
      const res = await handle(req, env, s.fn, () => NOW);
      expect(res.status).toBe(400);
      expect(await res.text()).toContain('start again');
      expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
      expect(s.calls.length).toBe(0);
      expect(await readSpotify(env.DB)).toBeNull();
    }
  });

  test('a token exchange Spotify refuses stores nothing', async () => {
    const env = makeEnv();
    const refuse = (async () => Response.json({ error: 'invalid_grant' }, { status: 400 })) as unknown as typeof fetch;
    const res = await handle(callback('?code=abc&state=s1', 'spotify_state=s1'), env, refuse, () => NOW);
    expect(res.status).toBe(502);
    expect(await readSpotify(env.DB)).toBeNull();
  });

  test('a second sign-in keeps last_emailed_at and clears broken_at', async () => {
    const env = makeEnv();
    await saveSignIn(env.DB, { refresh_token: 'old', access_token: 'old', access_expires: 1, user_id: 'd_majoryt' }, 1);
    await updateSpotify(env.DB, { status: 'broken', broken_at: 5, last_error: 'invalid_grant', last_emailed_at: 7 });
    await handle(callback('?code=abc&state=s1', 'spotify_state=s1'), env, spotify().fn, () => NOW);
    const row = await readSpotify(env.DB);
    expect(row?.status).toBe('ok');
    expect(row?.broken_at).toBeNull();
    expect(row?.last_error).toBeNull();
    expect(row?.last_emailed_at).toBe(7);
    expect(row?.authorized_at).toBe(NOW);
  });
});

describe('the store', () => {
  test('updateSpotify refuses a column that is not in the row', async () => {
    const env = makeEnv();
    await saveSignIn(env.DB, { refresh_token: 'r', access_token: 'a', access_expires: 1, user_id: 'u' }, 1);
    await expect(updateSpotify(env.DB, { ['id; DROP TABLE spotify' as 'status']: 'ok' })).rejects.toThrow();
  });
});
