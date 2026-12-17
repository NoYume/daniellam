import { describe, expect, test } from 'bun:test';
import { handle } from '../../worker/index';
import type { Env } from '../../worker/env';
import { saveSignIn, updateSpotify } from '../../worker/spotify-store';
import { fakeD1 } from './fake-d1';

const meta = {
  track_name: 'Drowning',
  artist_name: 'WOODZ',
  additional_info: { origin_url: 'https://open.spotify.com/track/drowning' },
};
const nothingPlaying = { payload: { count: 0, listens: [], playing_now: true } };
const playingNow = { payload: { count: 1, listens: [{ playing_now: true, track_metadata: meta }] } };
const latest = { payload: { count: 1, listens: [{ listened_at: 1796953289, track_metadata: meta }] } };
const PLAYING_URL = 'https://api.listenbrainz.org/1/user/NoYume/playing-now';
const LISTENS_URL = 'https://api.listenbrainz.org/1/user/NoYume/listens?count=1';

function makeEnv(over: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response('asset') },
    DB: undefined as unknown as Env['DB'],
    LISTEN_BRAINZ_API_KEY: 'test-key',
    LISTEN_BRAINZ_USER: 'NoYume',
    SPOTIFY_CLIENT_ID: 'cid',
    SPOTIFY_USER_ID: 'd_majoryt',
    REMINDER_TO: 'me@example.com',
    ...over,
  };
}

type Call = { url: string; init?: RequestInit };
function fakeFetch(answer: (url: string) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return answer(String(input));
  }) as typeof fetch;
  return { fn, calls };
}

// ListenBrainz answering playing-now and listens with these bodies.
const listenBrainz = (playing: unknown, recent: unknown = latest) =>
  fakeFetch((url) => Response.json(url.includes('/playing-now') ? playing : recent));

const get = (path: string) => new Request(`https://www.danielwlam.com${path}`);

describe('GET /api/now-playing', () => {
  test('answers the playing-now track as JSON without asking for older listens', async () => {
    const f = listenBrainz(playingNow);
    const res = await handle(get('/api/now-playing'), makeEnv(), f.fn);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.json()).toEqual({
      track: {
        name: 'Drowning',
        artist: 'WOODZ',
        album: '',
        url: 'https://open.spotify.com/track/drowning',
        cover: null,
        preview: null,
        nowPlaying: true,
        playedAt: null,
      },
    });
    expect(f.calls.map((c) => c.url)).toEqual([PLAYING_URL]);
  });

  test('with nothing playing, answers the latest listen and its time', async () => {
    const f = listenBrainz(nothingPlaying);
    const res = await handle(get('/api/now-playing'), makeEnv(), f.fn);
    expect(await res.json()).toEqual({
      track: {
        name: 'Drowning',
        artist: 'WOODZ',
        album: '',
        url: 'https://open.spotify.com/track/drowning',
        cover: null,
        preview: null,
        nowPlaying: false,
        playedAt: 1796953289000,
      },
    });
    expect(f.calls.map((c) => c.url)).toEqual([PLAYING_URL, LISTENS_URL]);
  });

  test('sends the token and its user agent on each request', async () => {
    const f = listenBrainz(nothingPlaying);
    await handle(get('/api/now-playing'), makeEnv(), f.fn);
    expect(f.calls.length).toBe(2);
    for (const call of f.calls) {
      const headers = new Headers(call.init?.headers);
      expect(headers.get('authorization')).toBe('Token test-key');
      expect(headers.get('user-agent')).toBe('daniellam-site');
    }
  });

  test('still answers without a token, sending no Authorization header', async () => {
    const f = listenBrainz(playingNow);
    const res = await handle(get('/api/now-playing'), makeEnv({ LISTEN_BRAINZ_API_KEY: undefined }), f.fn);
    expect((await res.json()).track.name).toBe('Drowning');
    expect(new Headers(f.calls[0].init?.headers).has('authorization')).toBe(false);
  });

  for (const [label, answer] of [
    ['the request throws', () => { throw new Error('network'); }],
    ['ListenBrainz answers 429', () => new Response('slow down', { status: 429 })],
    ['the body is not JSON', () => new Response('<html>', { status: 200 })],
    ['ListenBrainz sends an error body with 200', () => Response.json({ code: 404, error: 'Cannot find user: x' })],
    ['nothing plays and there are no listens', (url: string) =>
      Response.json(url.includes('/playing-now') ? nothingPlaying : { payload: { count: 0, listens: [] } })],
  ] as const) {
    test(`answers null with 200 when ${label}`, async () => {
      const f = fakeFetch(answer as (url: string) => Response);
      const res = await handle(get('/api/now-playing'), makeEnv(), f.fn);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ track: null });
    });
  }
});

describe('GET /api/now-playing from Spotify', () => {
  const NOW = Date.UTC(2026, 11, 14, 12);
  const spotifyItem = {
    id: 'sp1',
    name: 'Love wins all',
    artists: [{ name: 'IU' }],
    album: { name: 'Love wins all', images: [{ url: 'https://i.scdn.co/image/300', width: 300, height: 300 }] },
    external_urls: { spotify: 'https://open.spotify.com/track/sp1' },
  };
  async function signedInEnv() {
    const DB = fakeD1();
    await saveSignIn(DB, { refresh_token: 'rt', access_token: 'at', access_expires: NOW + 3600_000, user_id: 'd_majoryt' }, NOW);
    return makeEnv({ DB });
  }
  // Spotify playing `spotifyItem`, or answering `status`; ListenBrainz as in the tests above.
  const both = (status = 200) =>
    fakeFetch((url) => {
      if (url.startsWith('https://itunes.apple.com/')) {
        return Response.json({ results: [{ artistName: 'IU', previewUrl: 'https://audio-ssl.itunes.apple.com/iu.m4a' }] });
      }
      if (url.startsWith('https://api.spotify.com/')) {
        return status === 200
          ? Response.json({ is_playing: true, currently_playing_type: 'track', item: spotifyItem })
          : new Response('error', { status });
      }
      return Response.json(url.includes('/playing-now') ? playingNow : latest);
    });

  test('answers from Spotify when signed in, without asking ListenBrainz', async () => {
    const f = both();
    const res = await handle(get('/api/now-playing'), await signedInEnv(), f.fn, () => NOW);
    const { track } = await res.json();
    expect(track).toMatchObject({ name: 'Love wins all', artist: 'IU', nowPlaying: true, url: 'https://open.spotify.com/track/sp1' });
    expect(track.cover.large).toBe('https://i.scdn.co/image/300');
    expect('id' in track).toBe(false);
    expect(track.preview).toBe('https://audio-ssl.itunes.apple.com/iu.m4a');
    expect(f.calls.some((c) => c.url.includes('listenbrainz'))).toBe(false);
  });

  test('falls back to ListenBrainz when not signed in', async () => {
    const f = both();
    const res = await handle(get('/api/now-playing'), makeEnv({ DB: fakeD1() }), f.fn, () => NOW);
    expect((await res.json()).track.name).toBe('Drowning');
    expect(f.calls.some((c) => c.url.startsWith('https://api.spotify.com/'))).toBe(false);
  });

  test('falls back to ListenBrainz when the sign-in is broken', async () => {
    const env = await signedInEnv();
    await updateSpotify(env.DB, { status: 'broken', broken_at: NOW });
    const res = await handle(get('/api/now-playing'), env, both().fn, () => NOW);
    expect((await res.json()).track.name).toBe('Drowning');
  });

  test('a ListenBrainz track gets its preview too, keyed by artist and title', async () => {
    const DB = fakeD1();
    const f = fakeFetch((url) =>
      url.startsWith('https://itunes.apple.com/')
        ? Response.json({ results: [{ artistName: 'WOODZ', previewUrl: 'https://audio-ssl.itunes.apple.com/w.m4a' }] })
        : Response.json(url.includes('/playing-now') ? playingNow : latest),
    );
    const res = await handle(get('/api/now-playing'), makeEnv({ DB }), f.fn, () => NOW);
    expect((await res.json()).track.preview).toBe('https://audio-ssl.itunes.apple.com/w.m4a');
    expect(DB.db.query('SELECT key FROM previews').all()).toEqual([{ key: 'woodz|drowning' }]);
  });

  test('answers with preview null when DB is undefined', async () => {
    const f = fakeFetch((url) =>
      url.startsWith('https://itunes.apple.com/')
        ? Response.json({ results: [{ artistName: 'WOODZ', previewUrl: 'https://audio-ssl.itunes.apple.com/w.m4a' }] })
        : Response.json(url.includes('/playing-now') ? playingNow : latest),
    );
    const res = await handle(get('/api/now-playing'), makeEnv(), f.fn, () => NOW);
    expect(res.status).toBe(200);
    const { track } = await res.json();
    expect(track.name).toBe('Drowning');
    expect(track.preview).toBeNull();
  });

  test('falls back to ListenBrainz when Spotify answers 500', async () => {
    const res = await handle(get('/api/now-playing'), await signedInEnv(), both(500).fn, () => NOW);
    expect(res.status).toBe(200);
    expect((await res.json()).track.name).toBe('Drowning');
  });
});

describe('GET /api/recent', () => {
  const NOW = Date.UTC(2026, 11, 14, 12);
  const sp = (id: string, name: string, artist: string) => ({
    id,
    name,
    artists: [{ name: artist }],
    album: { name: 'Album', images: [{ url: `https://i.scdn.co/image/${id}`, width: 300, height: 300 }] },
    external_urls: { spotify: `https://open.spotify.com/track/${id}` },
  });
  const plays = {
    items: [
      { track: sp('a1', 'Love wins all', 'IU'), played_at: '2026-12-14T11:00:00.000Z' },
      { track: sp('b2', 'Drowning', 'WOODZ'), played_at: '2026-12-14T10:00:00.000Z' },
    ],
  };
  const lbListens = { payload: { count: 1, listens: [{ listened_at: 1796953289, track_metadata: meta }] } };
  async function signedInEnv() {
    const DB = fakeD1();
    await saveSignIn(DB, { refresh_token: 'rt', access_token: 'at', access_expires: NOW + 3600_000, user_id: 'd_majoryt' }, NOW);
    return makeEnv({ DB });
  }
  // Spotify answering `spotify` (or a status), ListenBrainz `lbListens`, iTunes a preview for IU only.
  const world = (spotify: number | { current: Response | null; recent: unknown } = { current: null, recent: plays }) =>
    fakeFetch((url) => {
      if (url.startsWith('https://itunes.apple.com/')) {
        return Response.json({
          results: url.includes('IU') ? [{ artistName: 'IU', previewUrl: 'https://audio-ssl.itunes.apple.com/iu.m4a' }] : [],
        });
      }
      if (url.startsWith('https://open.spotify.com/oembed')) return Response.json({ thumbnail_url: 'https://i.scdn.co/image/oembed' });
      if (url.startsWith('https://api.spotify.com/')) {
        if (typeof spotify === 'number') return new Response('error', { status: spotify });
        if (url.includes('currently-playing')) return spotify.current ?? new Response(null, { status: 204 });
        return Response.json(spotify.recent);
      }
      return Response.json(lbListens);
    });

  test('signed in: Spotify tracks with their previews, cached 30 s', async () => {
    const f = world();
    const res = await handle(get('/api/recent'), await signedInEnv(), f.fn, () => NOW);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=30');
    const { tracks } = (await res.json()) as { tracks: Record<string, unknown>[] };
    expect(tracks.map((t) => t.name)).toEqual(['Love wins all', 'Drowning']);
    expect(tracks[0].preview).toBe('https://audio-ssl.itunes.apple.com/iu.m4a');
    expect(tracks[1].preview).toBeNull();
    expect(tracks.some((t) => 'id' in t)).toBe(false);
    expect(f.calls.some((c) => c.url.includes('listenbrainz'))).toBe(false);
  });

  test('not signed in: ListenBrainz', async () => {
    const res = await handle(get('/api/recent'), makeEnv({ DB: fakeD1() }), world().fn, () => NOW);
    const { tracks } = (await res.json()) as { tracks: { name: string; cover: unknown }[] };
    expect(tracks.map((t) => t.name)).toEqual(['Drowning']);
    expect(tracks[0].cover).toEqual({ large: 'https://i.scdn.co/image/oembed', small: 'https://i.scdn.co/image/oembed' });
  });

  test('Spotify fails: ListenBrainz', async () => {
    const res = await handle(get('/api/recent'), await signedInEnv(), world(500).fn, () => NOW);
    expect(((await res.json()) as { tracks: { name: string }[] }).tracks.map((t) => t.name)).toEqual(['Drowning']);
  });

  test('Spotify answers no plays: ListenBrainz', async () => {
    const res = await handle(get('/api/recent'), await signedInEnv(), world({ current: null, recent: { items: [] } }).fn, () => NOW);
    expect(((await res.json()) as { tracks: { name: string }[] }).tracks.map((t) => t.name)).toEqual(['Drowning']);
  });

  test('POST is 404', async () => {
    const res = await handle(new Request('https://www.danielwlam.com/api/recent', { method: 'POST' }), makeEnv(), world().fn, () => NOW);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not found' });
  });
});

describe('routing', () => {
  test('an unknown API path is a JSON 404', async () => {
    const res = await handle(get('/api/nope'), makeEnv(), fakeFetch(() => new Response()).fn);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    await res.json();
  });

  test('other paths go to the static assets unchanged', async () => {
    const res = await handle(get('/shots/'), makeEnv(), fakeFetch(() => new Response()).fn);
    expect(await res.text()).toBe('asset');
  });
});

describe('POST /api/visit', () => {
  const post = (url: string, origin?: string, cf?: { city?: string; country?: string }) => {
    const req = new Request(url, { method: 'POST', headers: origin ? { Origin: origin } : {} });
    if (cf) Object.defineProperty(req, 'cf', { value: cf });
    return req;
  };
  const prod = 'https://www.danielwlam.com/api/visit';
  // 0 also when the table was never created: a refused request never touches D1.
  const count = (d: ReturnType<typeof fakeD1>) => {
    const made = d.db.query("SELECT name FROM sqlite_master WHERE name = 'visits'").get();
    return made ? (d.db.query('SELECT count FROM visits WHERE id = 1').get() as { count: number }).count : 0;
  };
  const noFetch = fakeFetch(() => new Response()).fn;

  test('counts a visit from the site and names the previous one', async () => {
    const DB = fakeD1();
    const env = makeEnv({ DB });
    const first = await handle(post(prod, 'https://www.danielwlam.com', { city: 'Austin', country: 'US' }), env, noFetch, () => 5000);
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('no-store');
    expect(await first.json()).toEqual({ count: 1, previous: null });
    const second = await handle(post(prod, 'https://www.danielwlam.com', { city: 'Tokyo', country: 'JP' }), env, noFetch, () => 6000);
    expect(await second.json()).toEqual({ count: 2, previous: { city: 'Austin', country: 'US', at: 5000 } });
  });

  test('refuses another origin', async () => {
    const DB = fakeD1();
    const res = await handle(post(prod, 'https://evil.example'), makeEnv({ DB }), noFetch);
    expect(res.status).toBe(403);
    expect(count(DB)).toBe(0);
  });

  test('refuses a request with no Origin', async () => {
    const DB = fakeD1();
    const res = await handle(post(prod), makeEnv({ DB }), noFetch);
    expect(res.status).toBe(403);
    expect(count(DB)).toBe(0);
  });

  test('GET is a JSON 405', async () => {
    const DB = fakeD1();
    const res = await handle(new Request(prod), makeEnv({ DB }), noFetch);
    expect(res.status).toBe(405);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(count(DB)).toBe(0);
  });

  test('a preview host reads the numbers without counting', async () => {
    const DB = fakeD1();
    const env = makeEnv({ DB });
    await handle(post(prod, 'https://www.danielwlam.com'), env, noFetch, () => 5000);
    const preview = 'https://feature-x-daniellam.daniel-wingchi-lam.workers.dev';
    const res = await handle(post(`${preview}/api/visit`, preview), env, noFetch);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 1, previous: { city: null, country: null, at: 5000 } });
    expect(count(DB)).toBe(1);
  });

  test('COUNT_ANY_HOST lets a local run count', async () => {
    const DB = fakeD1();
    const env = makeEnv({ DB, COUNT_ANY_HOST: '1' });
    const res = await handle(post('http://localhost:8788/api/visit', 'http://localhost:8788'), env, noFetch);
    expect((await res.json()).count).toBe(1);
  });

  test('a D1 failure is a JSON 503', async () => {
    const broken = { prepare() { throw new Error('D1 down'); }, batch() { throw new Error('D1 down'); } };
    const res = await handle(post(prod, 'https://www.danielwlam.com'), makeEnv({ DB: broken as unknown as Env['DB'] }), noFetch);
    expect(res.status).toBe(503);
    await res.json();
  });
});
