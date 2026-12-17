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

function listensOf(json: unknown): Listen[] {
  const list = (json as { payload?: { listens?: unknown } } | null)?.payload?.listens;
  return Array.isArray(list) ? (list as Listen[]) : [];
}

/** The first listen in a playing-now or listens body, or null for anything else. */
export function parseListens(json: unknown, playing: boolean): Track | null {
  return toTrack(listensOf(json)[0], playing);
}

/** Every listen in a listens body that has a title and an artist, as past plays. */
export function parseAllListens(json: unknown): Track[] {
  return listensOf(json)
    .map((l) => toTrack(l, false))
    .filter((t): t is Track => t !== null);
}

function toTrack(l: Listen | undefined, playing: boolean): Track | null {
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
function reader(env: Env, fetcher: typeof fetch): (path: string) => Promise<unknown> {
  const base = `https://api.listenbrainz.org/1/user/${encodeURIComponent(env.LISTEN_BRAINZ_USER)}`;
  const headers: Record<string, string> = { 'User-Agent': 'daniellam-site' };
  if (env.LISTEN_BRAINZ_API_KEY) headers.Authorization = `Token ${env.LISTEN_BRAINZ_API_KEY}`;
  return async (path: string) => {
    const res = await fetcher(base + path, { headers });
    if (!res.ok) throw new Error(`ListenBrainz ${res.status}`);
    return res.json();
  };
}

export async function listenBrainzNowPlaying(env: Env, fetcher: typeof fetch): Promise<NowPlaying> {
  const get = reader(env, fetcher);
  try {
    const playing = parseListens(await get('/playing-now'), true);
    if (playing) return { track: playing };
    return { track: parseListens(await get('/listens?count=1'), false) };
  } catch {
    return { track: null };
  }
}

// ListenBrainz has no covers; Spotify's oEmbed gives one for a listen with a Spotify track link.
async function oembedCover(url: string, fetcher: typeof fetch): Promise<Track['cover']> {
  if (!url.startsWith('https://open.spotify.com/track/')) return null;
  try {
    const res = await fetcher(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const thumb = ((await res.json()) as { thumbnail_url?: unknown }).thumbnail_url;
    return typeof thumb === 'string' && thumb ? { large: thumb, small: thumb } : null;
  } catch {
    return null;
  }
}

/** The last 10 listens with covers from Spotify's oEmbed, or [] when ListenBrainz fails. */
export async function listenBrainzRecent(env: Env, fetcher: typeof fetch): Promise<Track[]> {
  let tracks: Track[];
  try {
    tracks = parseAllListens(await reader(env, fetcher)('/listens?count=10'));
  } catch {
    return [];
  }
  const covers = await Promise.all(tracks.map((t) => oembedCover(t.url, fetcher)));
  return tracks.map((t, i) => ({ ...t, cover: covers[i] }));
}
