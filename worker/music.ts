// The hero's song: Spotify when signed in, else ListenBrainz, which Spotify
// also feeds. A Spotify failure of any kind falls back, so the line never
// goes blank because of the sign-in.
import type { NowPlaying } from '../src/lib/api-types';
import type { Env } from './env';
import { listenBrainzNowPlaying } from './listenbrainz';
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

export async function nowPlaying(env: Env, fetcher: typeof fetch, now: number): Promise<NowPlaying> {
  const sp = await fromSpotify(env, fetcher, now);
  if (!sp) return listenBrainzNowPlaying(env, fetcher);
  const { id: _id, ...track } = sp;
  return { track };
}
