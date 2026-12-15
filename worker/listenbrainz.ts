import type { NowPlaying, Track } from '../src/lib/api-types';
import type { Env } from './env';

type Listen = {
  listened_at?: unknown;
  track_metadata?: {
    track_name?: unknown;
    artist_name?: unknown;
    release_name?: unknown;
    additional_info?: { origin_url?: unknown };
  };
};

/** The first listen in a playing-now or listens body, or null for anything else. */
export function parseListens(json: unknown, playing: boolean): Track | null {
  const list = (json as { payload?: { listens?: unknown } } | null)?.payload?.listens;
  const l = (Array.isArray(list) ? list[0] : undefined) as Listen | undefined;
  const m = l?.track_metadata;
  if (!m || typeof m.track_name !== 'string' || !m.track_name) return null;
  if (typeof m.artist_name !== 'string' || !m.artist_name) return null;
  // Spotify imports carry the track's open.spotify.com link here.
  const url = m.additional_info?.origin_url;
  const at = Number(l.listened_at);
  return {
    name: m.track_name,
    artist: m.artist_name,
    album: typeof m.release_name === 'string' ? m.release_name : '',
    url: typeof url === 'string' ? url : '',
    cover: null,
    preview: null,
    nowPlaying: playing,
    playedAt: !playing && Number.isFinite(at) ? at * 1000 : null,
  };
}

// Reads need no token; sending one gives the site its own rate limit.
export async function listenBrainzNowPlaying(env: Env, fetcher: typeof fetch): Promise<NowPlaying> {
  const base = `https://api.listenbrainz.org/1/user/${encodeURIComponent(env.LISTEN_BRAINZ_USER)}`;
  const headers: Record<string, string> = { 'User-Agent': 'daniellam-site' };
  if (env.LISTEN_BRAINZ_API_KEY) headers.Authorization = `Token ${env.LISTEN_BRAINZ_API_KEY}`;
  const get = async (path: string) => {
    const res = await fetcher(base + path, { headers });
    if (!res.ok) throw new Error(`ListenBrainz ${res.status}`);
    return res.json();
  };
  try {
    const playing = parseListens(await get('/playing-now'), true);
    if (playing) return { track: playing };
    return { track: parseListens(await get('/listens?count=1'), false) };
  } catch {
    return { track: null };
  }
}
