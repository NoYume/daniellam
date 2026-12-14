import { describe, expect, test } from 'bun:test';
import { parseListens } from '../../worker/listenbrainz';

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
