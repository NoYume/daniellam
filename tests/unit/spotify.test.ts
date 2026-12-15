import { describe, expect, test } from 'bun:test';
import type { D1Stmt, Env } from '../../worker/env';
import { accessToken, refreshAccess } from '../../worker/spotify-auth';
import { parseItem, spotifyNowPlaying, spotifyRecent } from '../../worker/spotify';
import { readSpotify, saveSignIn, updateSpotify } from '../../worker/spotify-store';
import { fakeD1 } from './fake-d1';

const NOW = Date.UTC(2026, 11, 14, 12);
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const CURRENT = 'https://api.spotify.com/v1/me/player/currently-playing';
const RECENT = 'https://api.spotify.com/v1/me/player/recently-played?limit=1';

// Shaped like Spotify's track objects.
const item = {
  id: '5Qxyz',
  name: 'Drowning',
  is_local: false,
  artists: [{ name: 'WOODZ' }, { name: 'Someone' }],
  album: {
    name: 'OO-LI',
    images: [
      { url: 'https://i.scdn.co/image/640', width: 640, height: 640 },
      { url: 'https://i.scdn.co/image/300', width: 300, height: 300 },
      { url: 'https://i.scdn.co/image/64', width: 64, height: 64 },
    ],
  },
  external_urls: { spotify: 'https://open.spotify.com/track/5Qxyz' },
};
const recent = (track: unknown = item) => ({ items: [{ track, played_at: '2026-12-14T10:00:00.000Z' }] });

type Call = { url: string; init?: RequestInit };
function fakeFetch(answer: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return answer(String(input), init);
  }) as typeof fetch;
  return { fn, calls };
}

function makeEnv(): Env {
  return {
    ASSETS: { fetch: async () => new Response('asset') },
    DB: fakeD1(),
    LISTEN_BRAINZ_USER: 'NoYume',
    SPOTIFY_CLIENT_ID: 'cid',
    SPOTIFY_CLIENT_SECRET: 'secret',
    SPOTIFY_USER_ID: 'd_majoryt',
    REMINDER_TO: 'me@example.com',
  };
}

async function signedIn(accessExpires = NOW + 3600_000) {
  const env = makeEnv();
  await saveSignIn(env.DB, { refresh_token: 'rt1', access_token: 'at1', access_expires: accessExpires, user_id: 'd_majoryt' }, NOW - 86_400_000);
  return env;
}

describe('parseItem', () => {
  test('reads a track: artists joined, album, both covers, the Spotify link', () => {
    expect(parseItem(item, false, 5)).toEqual({
      id: '5Qxyz',
      name: 'Drowning',
      artist: 'WOODZ, Someone',
      album: 'OO-LI',
      url: 'https://open.spotify.com/track/5Qxyz',
      cover: { large: 'https://i.scdn.co/image/300', small: 'https://i.scdn.co/image/64' },
      preview: null,
      nowPlaying: false,
      playedAt: 5,
    });
  });

  test('a local file has no id and no cover', () => {
    const local = { ...item, id: null, is_local: true, album: { name: '', images: [] }, external_urls: {} };
    const t = parseItem(local, true, null);
    expect(t?.id).toBeNull();
    expect(t?.cover).toBeNull();
    expect(t?.url).toBe('');
    expect(t?.nowPlaying).toBe(true);
  });

  test('anything without a name or an artist is null', () => {
    expect(parseItem({ ...item, name: '' }, false, 1)).toBeNull();
    expect(parseItem({ ...item, artists: [] }, false, 1)).toBeNull();
    expect(parseItem(null, false, 1)).toBeNull();
  });
});

describe('spotifyNowPlaying', () => {
  test('a playing track is one request, now playing, no time', async () => {
    const f = fakeFetch(() => Response.json({ is_playing: true, currently_playing_type: 'track', item }));
    const t = await spotifyNowPlaying('at1', f.fn);
    expect(t?.nowPlaying).toBe(true);
    expect(t?.playedAt).toBeNull();
    expect(f.calls.map((c) => c.url)).toEqual([CURRENT]);
    expect(new Headers(f.calls[0].init?.headers).get('authorization')).toBe('Bearer at1');
  });

  test('204, paused, an episode and an ad fall through to the latest play', async () => {
    const answers = [
      new Response(null, { status: 204 }),
      Response.json({ is_playing: false, currently_playing_type: 'track', item }),
      Response.json({ is_playing: true, currently_playing_type: 'episode', item: { name: 'A podcast' } }),
      Response.json({ is_playing: true, currently_playing_type: 'ad', item: null }),
    ];
    for (const current of answers) {
      const f = fakeFetch((url) => (url === CURRENT ? current : Response.json(recent())));
      const t = await spotifyNowPlaying('at1', f.fn);
      expect(f.calls.map((c) => c.url)).toEqual([CURRENT, RECENT]);
      expect(t?.nowPlaying).toBe(false);
      expect(t?.playedAt).toBe(Date.parse('2026-12-14T10:00:00.000Z'));
    }
  });

  test('a 429 throws', async () => {
    const f = fakeFetch(() => new Response('slow down', { status: 429 }));
    await expect(spotifyNowPlaying('at1', f.fn)).rejects.toThrow();
  });
});

const RECENT_10 = 'https://api.spotify.com/v1/me/player/recently-played?limit=10';
const tenPlays = () => ({
  items: Array.from({ length: 10 }, (_, i) => ({
    track: { ...item, id: `id${i}`, name: `Song ${i}` },
    played_at: new Date(Date.UTC(2026, 11, 14, 10 - i)).toISOString(),
  })),
});

describe('spotifyRecent', () => {
  test('a playing track comes first, then the recent plays, 10 in all', async () => {
    const f = fakeFetch((url) =>
      url === CURRENT ? Response.json({ is_playing: true, currently_playing_type: 'track', item }) : Response.json(tenPlays()),
    );
    const list = await spotifyRecent('at1', f.fn);
    expect(list.length).toBe(10);
    expect(list[0].nowPlaying).toBe(true);
    expect(list[0].name).toBe('Drowning');
    expect(list[1].name).toBe('Song 0');
    expect(list[1].playedAt).toBe(Date.parse(tenPlays().items[0].played_at));
    expect(f.calls.map((c) => c.url)).toEqual([CURRENT, RECENT_10]);
  });

  test('nothing playing gives the 10 recent plays', async () => {
    const f = fakeFetch((url) => (url === CURRENT ? new Response(null, { status: 204 }) : Response.json(tenPlays())));
    const list = await spotifyRecent('at1', f.fn);
    expect(list.length).toBe(10);
    expect(list.every((t) => !t.nowPlaying)).toBe(true);
    expect(list.map((t) => t.name)).toEqual(Array.from({ length: 10 }, (_, i) => `Song ${i}`));
  });

  test('a song played twice is listed twice', async () => {
    const twice = {
      items: [
        { track: item, played_at: '2026-12-14T10:00:00.000Z' },
        { track: item, played_at: '2026-12-14T09:56:00.000Z' },
      ],
    };
    const f = fakeFetch((url) => (url === CURRENT ? new Response(null, { status: 204 }) : Response.json(twice)));
    const list = await spotifyRecent('at1', f.fn);
    expect(list.map((t) => t.id)).toEqual(['5Qxyz', '5Qxyz']);
    expect(list.map((t) => t.playedAt)).toEqual([Date.parse('2026-12-14T10:00:00.000Z'), Date.parse('2026-12-14T09:56:00.000Z')]);
  });

  test('a failed request throws', async () => {
    const f = fakeFetch((url) => (url === CURRENT ? new Response(null, { status: 204 }) : new Response('slow down', { status: 429 })));
    await expect(spotifyRecent('at1', f.fn)).rejects.toThrow();
  });
});

describe('access tokens', () => {
  test('reuses the stored access token while more than 60 s remain', async () => {
    const env = await signedIn(NOW + 61_000);
    const f = fakeFetch(() => new Response('no', { status: 500 }));
    expect(await accessToken(env, f.fn, NOW)).toBe('at1');
    expect(f.calls.length).toBe(0);
  });

  test('refreshes with 60 s or less left and saves the new expiry', async () => {
    const env = await signedIn(NOW + 60_000);
    const f = fakeFetch(() => Response.json({ access_token: 'at2', expires_in: 3600 }));
    expect(await accessToken(env, f.fn, NOW)).toBe('at2');
    expect(f.calls[0].url).toBe(TOKEN_URL);
    const body = new URLSearchParams(String(f.calls[0].init?.body));
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe('rt1');
    const row = await readSpotify(env.DB);
    expect(row?.access_token).toBe('at2');
    expect(row?.access_expires).toBe(NOW + 3600_000);
    expect(row?.refresh_token).toBe('rt1');
  });

  test('a refresh that returns a new refresh token replaces the stored one', async () => {
    const env = await signedIn(NOW);
    const f = fakeFetch(() => Response.json({ access_token: 'at2', expires_in: 3600, refresh_token: 'rt2' }));
    await accessToken(env, f.fn, NOW);
    expect((await readSpotify(env.DB))?.refresh_token).toBe('rt2');
  });

  test('invalid_grant marks the row broken with broken_at and returns null', async () => {
    const env = await signedIn(NOW);
    const f = fakeFetch(() => Response.json({ error: 'invalid_grant', error_description: 'Refresh token revoked' }, { status: 400 }));
    expect(await accessToken(env, f.fn, NOW)).toBeNull();
    const row = await readSpotify(env.DB);
    expect(row?.status).toBe('broken');
    expect(row?.broken_at).toBe(NOW);
    expect(row?.last_error).toContain('invalid_grant');
  });

  test('invalid_grant after another request rotated the token is not broken', async () => {
    const env = await signedIn(NOW);
    const row = (await readSpotify(env.DB))!;
    // Another request refreshed first and stored a new pair; this one still holds rt1.
    await updateSpotify(env.DB, { refresh_token: 'rt2', access_token: 'at2', access_expires: NOW + 3600_000 });
    const f = fakeFetch(() => Response.json({ error: 'invalid_grant' }, { status: 400 }));
    expect(await refreshAccess(env, f.fn, row, NOW)).toEqual({ ok: true, token: 'at2' });
    expect((await readSpotify(env.DB))?.status).toBe('ok');
  });

  test('a 503 or another 4xx records last_error and keeps status ok', async () => {
    for (const res of [
      () => new Response('down', { status: 503 }),
      () => Response.json({ error: 'invalid_client' }, { status: 401 }),
    ]) {
      const env = await signedIn(NOW);
      const f = fakeFetch(res);
      const row = (await readSpotify(env.DB))!;
      const r = await refreshAccess(env, f.fn, row, NOW);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.kind).toBe('transient');
      const after = await readSpotify(env.DB);
      expect(after?.status).toBe('ok');
      expect(after?.last_error).toBeTruthy();
    }
  });

  test('a refresh that keeps failing records when it started, and a good one clears it', async () => {
    const env = await signedIn(NOW);
    const down = fakeFetch(() => new Response('down', { status: 503 }));
    await refreshAccess(env, down.fn, (await readSpotify(env.DB))!, NOW);
    expect((await readSpotify(env.DB))?.failing_since).toBe(NOW);
    await refreshAccess(env, down.fn, (await readSpotify(env.DB))!, NOW + 86_400_000);
    expect((await readSpotify(env.DB))?.failing_since).toBe(NOW);
    const up = fakeFetch(() => Response.json({ access_token: 'at2', expires_in: 3600 }));
    await refreshAccess(env, up.fn, (await readSpotify(env.DB))!, NOW + 2 * 86_400_000);
    const row = await readSpotify(env.DB);
    expect(row?.failing_since).toBeNull();
    expect(row?.last_error).toBeNull();
  });

  test('a good refresh clears a broken mark a racing request left', async () => {
    const env = await signedIn(NOW);
    const row = (await readSpotify(env.DB))!;
    // B sends rt1 after A already traded it, and its invalid_grant lands first.
    await refreshAccess(env, fakeFetch(() => Response.json({ error: 'invalid_grant' }, { status: 400 })).fn, row, NOW);
    expect((await readSpotify(env.DB))?.status).toBe('broken');
    // A's answer, with the rotated pair, is saved after.
    await refreshAccess(env, fakeFetch(() => Response.json({ access_token: 'at2', expires_in: 3600, refresh_token: 'rt2' })).fn, row, NOW);
    const after = await readSpotify(env.DB);
    expect(after?.status).toBe('ok');
    expect(after?.broken_at).toBeNull();
    expect(after?.refresh_token).toBe('rt2');
  });

  test('a rotation saved just before the broken write keeps the sign-in working', async () => {
    const env = await signedIn(NOW);
    const row = (await readSpotify(env.DB))!;
    const db = env.DB;
    // Another request saves its rotated pair at the last moment: right before
    // this request's broken write runs.
    const rotateFirst = (s: D1Stmt): D1Stmt => ({
      ...s,
      bind: (...v: unknown[]) => rotateFirst(s.bind(...v)),
      run: async () => {
        await db.prepare("UPDATE spotify SET refresh_token = 'rt2', access_token = 'at2' WHERE id = 1").run();
        return s.run();
      },
    });
    env.DB = { ...db, prepare: (sql) => (/broken/.test(sql) ? rotateFirst(db.prepare(sql)) : db.prepare(sql)) };
    const f = fakeFetch(() => Response.json({ error: 'invalid_grant' }, { status: 400 }));
    expect(await refreshAccess(env, f.fn, row, NOW)).toEqual({ ok: true, token: 'at2' });
    expect((await readSpotify(db))?.status).toBe('ok');
  });

  test('a network error is transient', async () => {
    const env = await signedIn(NOW);
    const f = fakeFetch(() => {
      throw new TypeError('network');
    });
    const r = await refreshAccess(env, f.fn, (await readSpotify(env.DB))!, NOW);
    expect(r).toMatchObject({ ok: false, kind: 'transient' });
  });

  test('a broken row makes no Spotify call', async () => {
    const env = await signedIn(NOW);
    await updateSpotify(env.DB, { status: 'broken', broken_at: NOW });
    const f = fakeFetch(() => Response.json({ access_token: 'x', expires_in: 3600 }));
    expect(await accessToken(env, f.fn, NOW)).toBeNull();
    expect(f.calls.length).toBe(0);
  });

  test('no sign-in and a missing database both give null', async () => {
    const f = fakeFetch(() => Response.json({}));
    expect(await accessToken(makeEnv(), f.fn, NOW)).toBeNull();
    expect(await accessToken({ ...makeEnv(), DB: undefined as unknown as Env['DB'] }, f.fn, NOW)).toBeNull();
  });
});
