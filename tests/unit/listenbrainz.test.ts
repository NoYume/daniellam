import { describe, expect, test } from 'bun:test';
import { listenBrainzRecent, parseAllListens, parseListens } from '../../worker/listenbrainz';

// Shaped like ListenBrainz's playing-now and listens payloads for a Spotify import.
const meta = {
  track_name: 'Distant Echoes',
  artist_name: 'VXLLAIN, VØJ, Narvent',
  release_name: 'Distant Echoes',
  additional_info: { origin_url: 'https://open.spotify.com/track/2DgL722jfzULRS4tGo5OEq' },
};
const playingNow = { payload: { count: 1, playing_now: true, listens: [{ playing_now: true, track_metadata: meta }] } };
const listens = { payload: { count: 1, listens: [{ listened_at: 1796967919, track_metadata: meta }] } };

describe('parseListens', () => {
  test('reads a playing-now listen', () => {
    expect(parseListens(playingNow, true)).toEqual({
      name: 'Distant Echoes',
      artist: 'VXLLAIN, VØJ, Narvent',
      album: 'Distant Echoes',
      url: 'https://open.spotify.com/track/2DgL722jfzULRS4tGo5OEq',
      cover: null,
      preview: null,
      nowPlaying: true,
      playedAt: null,
    });
  });

  test('reads a past listen and its time', () => {
    expect(parseListens(listens, false)).toEqual({
      name: 'Distant Echoes',
      artist: 'VXLLAIN, VØJ, Narvent',
      album: 'Distant Echoes',
      url: 'https://open.spotify.com/track/2DgL722jfzULRS4tGo5OEq',
      cover: null,
      preview: null,
      nowPlaying: false,
      playedAt: 1796967919000,
    });
  });

  test('leaves the link and the album empty when the listen has none', () => {
    const bare = { payload: { listens: [{ listened_at: 1, track_metadata: { track_name: 'a', artist_name: 'b' } }] } };
    expect(parseListens(bare, false)?.url).toBe('');
    expect(parseListens(bare, false)?.album).toBe('');
  });

  test('returns null for empty, error and malformed bodies', () => {
    expect(parseListens({ payload: { count: 0, listens: [], playing_now: true } }, true)).toBeNull();
    expect(parseListens({}, false)).toBeNull();
    expect(parseListens(null, false)).toBeNull();
    expect(parseListens({ code: 404, error: 'Cannot find user: x' }, false)).toBeNull();
    const without = (k: string) => ({ payload: { listens: [{ listened_at: 1, track_metadata: { ...meta, [k]: undefined } }] } });
    expect(parseListens(without('track_name'), false)).toBeNull();
    expect(parseListens(without('artist_name'), false)).toBeNull();
  });
});

const LB_LISTENS_10 = 'https://api.listenbrainz.org/1/user/NoYume/listens?count=10';
const lbEnv = {
  ASSETS: { fetch: async () => new Response('asset') },
  DB: undefined as never,
  LISTEN_BRAINZ_USER: 'NoYume',
  SPOTIFY_CLIENT_ID: 'cid',
  SPOTIFY_USER_ID: 'd_majoryt',
  REMINDER_TO: 'me@example.com',
};
const listen = (name: string, url?: string, at = 1796967919) => ({
  listened_at: at,
  track_metadata: { track_name: name, artist_name: 'WOODZ', release_name: 'OO-LI', additional_info: url ? { origin_url: url } : {} },
});
const three = {
  payload: {
    count: 3,
    listens: [
      listen('One', 'https://open.spotify.com/track/one', 1796967919),
      listen('Two', 'https://open.spotify.com/track/two', 1796967000),
      listen('Three', undefined, 1796966000),
    ],
  },
};
function lbFetch(answer: (url: string) => Response) {
  const urls: string[] = [];
  const fn = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return answer(String(input));
  }) as typeof fetch;
  return { fn, urls };
}

describe('listenBrainzRecent', () => {
  test('reads 10 listens with oEmbed covers', async () => {
    const f = lbFetch((url) =>
      url === LB_LISTENS_10 ? Response.json(three) : Response.json({ thumbnail_url: 'https://i.scdn.co/image/x' }),
    );
    const list = await listenBrainzRecent(lbEnv, f.fn);
    expect(list.map((t) => t.name)).toEqual(['One', 'Two', 'Three']);
    expect(list[0].cover).toEqual({ large: 'https://i.scdn.co/image/x', small: 'https://i.scdn.co/image/x' });
    expect(list[1].cover).toEqual({ large: 'https://i.scdn.co/image/x', small: 'https://i.scdn.co/image/x' });
    expect(list[2].cover).toBeNull();
    expect(list.every((t) => !t.nowPlaying)).toBe(true);
    expect(list[0].playedAt).toBe(1796967919 * 1000);
    const oembeds = f.urls.filter((u) => u.startsWith('https://open.spotify.com/oembed?url='));
    expect(oembeds).toEqual([
      `https://open.spotify.com/oembed?url=${encodeURIComponent('https://open.spotify.com/track/one')}`,
      `https://open.spotify.com/oembed?url=${encodeURIComponent('https://open.spotify.com/track/two')}`,
    ]);
  });

  test('a failed oEmbed leaves that cover null', async () => {
    const f = lbFetch((url) => (url === LB_LISTENS_10 ? Response.json(three) : new Response('no', { status: 500 })));
    const list = await listenBrainzRecent(lbEnv, f.fn);
    expect(list.length).toBe(3);
    expect(list.map((t) => t.cover)).toEqual([null, null, null]);
  });

  test('a ListenBrainz failure is an empty list', async () => {
    const f = lbFetch(() => new Response('down', { status: 503 }));
    expect(await listenBrainzRecent(lbEnv, f.fn)).toEqual([]);
  });
});

describe('parseAllListens', () => {
  test('reads every listen and skips malformed ones', () => {
    const body = { payload: { listens: [listen('One'), { track_metadata: { track_name: 'No artist' } }, listen('Two')] } };
    expect(parseAllListens(body).map((t) => t.name)).toEqual(['One', 'Two']);
    expect(parseAllListens(null)).toEqual([]);
  });
});
