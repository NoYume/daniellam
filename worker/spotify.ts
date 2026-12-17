// Reads Daniel's playback from Spotify's Web API with an access token.
import type { Track } from '../src/lib/api-types';

/** A Track plus Spotify's id, which keys the preview cache and never leaves the Worker. */
export type SpotifyTrack = Track & { id: string | null };

type Image = { url?: unknown; width?: unknown };
type Item = {
  id?: unknown;
  name?: unknown;
  artists?: { name?: unknown }[];
  album?: { name?: unknown; images?: Image[] };
  external_urls?: { spotify?: unknown };
};

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

// The image closest to `width`; Spotify sends 640, 300 and 64.
function closest(images: Image[], width: number): string | null {
  let best: { url: string; d: number } | null = null;
  for (const im of images) {
    const url = str(im.url);
    if (!url) continue;
    const d = Math.abs((typeof im.width === 'number' ? im.width : 0) - width);
    if (!best || d < best.d) best = { url, d };
  }
  return best?.url ?? null;
}

/** A Spotify track object as a Track, or null for anything without a name and an artist. */
export function parseItem(item: unknown, nowPlaying: boolean, playedAt: number | null): SpotifyTrack | null {
  const it = item as Item | null;
  const name = str(it?.name);
  const artist = (Array.isArray(it?.artists) ? it.artists : []).map((a) => str(a?.name)).filter(Boolean).join(', ');
  if (!it || !name || !artist) return null;
  const images = Array.isArray(it.album?.images) ? it.album.images : [];
  const large = closest(images, 300);
  const small = closest(images, 64);
  return {
    id: str(it.id) || null,
    name,
    artist,
    album: str(it.album?.name),
    url: str(it.external_urls?.spotify),
    cover: large && small ? { large, small } : null,
    preview: null,
    nowPlaying,
    playedAt,
  };
}

async function get(token: string, fetcher: typeof fetch, path: string): Promise<Response> {
  const res = await fetcher(`https://api.spotify.com/v1/me/player/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Spotify ${res.status}`);
  return res;
}

/** The song playing now, or else the latest play. Throws on any failed request. */
export async function spotifyNowPlaying(token: string, fetcher: typeof fetch): Promise<SpotifyTrack | null> {
  const current = await get(token, fetcher, 'currently-playing');
  if (current.status !== 204) {
    const body = (await current.json()) as { is_playing?: unknown; currently_playing_type?: unknown; item?: unknown };
    // Paused, a podcast or an ad: show the latest song instead.
    if (body.is_playing === true && body.currently_playing_type === 'track') {
      const track = parseItem(body.item, true, null);
      if (track) return track;
    }
  }
  const recent = (await (await get(token, fetcher, 'recently-played?limit=1')).json()) as {
    items?: { track?: unknown; played_at?: unknown }[];
  };
  const play = Array.isArray(recent.items) ? recent.items[0] : undefined;
  const at = Date.parse(str(play?.played_at));
  return play ? parseItem(play.track, false, Number.isFinite(at) ? at : null) : null;
}

/** The song playing now (if any), then the recent plays, newest first: 10 in all. Throws on any failed request. */
export async function spotifyRecent(token: string, fetcher: typeof fetch): Promise<SpotifyTrack[]> {
  const out: SpotifyTrack[] = [];
  const current = await get(token, fetcher, 'currently-playing');
  if (current.status !== 204) {
    const body = (await current.json()) as { is_playing?: unknown; currently_playing_type?: unknown; item?: unknown };
    if (body.is_playing === true && body.currently_playing_type === 'track') {
      const track = parseItem(body.item, true, null);
      if (track) out.push(track);
    }
  }
  const recent = (await (await get(token, fetcher, 'recently-played?limit=10')).json()) as {
    items?: { track?: unknown; played_at?: unknown }[];
  };
  for (const play of Array.isArray(recent.items) ? recent.items : []) {
    const at = Date.parse(str(play?.played_at));
    const track = parseItem(play?.track, false, Number.isFinite(at) ? at : null);
    if (track) out.push(track);
  }
  return out.slice(0, 10);
}
