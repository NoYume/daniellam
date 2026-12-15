// The hero's song: Spotify when signed in, else ListenBrainz, which Spotify
// also feeds. A Spotify failure of any kind falls back, so the line never
// goes blank because of the sign-in.
import type { NowPlaying, Track } from '../src/lib/api-types';
import type { Env } from './env';
import { listenBrainzNowPlaying } from './listenbrainz';
import { previewsFor } from './previews';
import { spotifyNowPlaying, type SpotifyTrack } from './spotify';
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
