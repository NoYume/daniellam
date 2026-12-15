// The hero's song: Spotify when signed in, else ListenBrainz, which Spotify
// also feeds. A Spotify failure of any kind falls back, so the line never
// goes blank because of the sign-in.
import type { NowPlaying, Recent, Track } from '../src/lib/api-types';
import type { Env } from './env';
import { listenBrainzNowPlaying, listenBrainzRecent } from './listenbrainz';
import { previewsFor } from './previews';
import { spotifyNowPlaying, spotifyRecent, type SpotifyTrack } from './spotify';
import { accessToken } from './spotify-auth';

async function fromSpotify(env: Env, fetcher: typeof fetch, now: number): Promise<SpotifyTrack | null> {
  const token = await accessToken(env, fetcher, now);
  if (!token) return null;
  try {
    return await spotifyNowPlaying(token, fetcher);
  } catch {
    return null;
  }
}

/** The preview cache's key: Spotify's id, or the artist and title for a ListenBrainz track. */
export const previewKey = (t: Track & { id?: string | null }): string => t.id ?? `${t.artist}|${t.name}`.toLowerCase();

export async function nowPlaying(env: Env, fetcher: typeof fetch, now: number): Promise<NowPlaying> {
  const sp = await fromSpotify(env, fetcher, now);
  const track: (Track & { id?: string | null }) | null = sp ?? (await listenBrainzNowPlaying(env, fetcher)).track;
  if (!track) return { track: null };
  let preview: string | null = null;
  try {
    [preview] = await previewsFor(env.DB, fetcher, [{ key: previewKey(track), artist: track.artist, name: track.name }], now);
  } catch {}
  const { id: _id, ...rest } = track;
  return { track: { ...rest, preview } };
}

/** The log page's last 10 plays: Spotify when it answers with any, else ListenBrainz. */
export async function recent(env: Env, fetcher: typeof fetch, now: number): Promise<Recent> {
  let list: (Track & { id?: string | null })[] = [];
  const token = await accessToken(env, fetcher, now);
  if (token) {
    try {
      list = await spotifyRecent(token, fetcher);
    } catch {}
  }
  if (!list.length) list = await listenBrainzRecent(env, fetcher);
  let previews: (string | null)[] = list.map(() => null);
  try {
    previews = await previewsFor(env.DB, fetcher, list.map((t) => ({ key: previewKey(t), artist: t.artist, name: t.name })), now);
  } catch {}
  return { tracks: list.map(({ id: _id, ...t }, i) => ({ ...t, preview: previews[i] })) };
}
