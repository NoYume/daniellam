import { expect, test } from 'bun:test';
import type { Track } from '../../src/lib/api-types';
import { since, whenLine } from '../../src/lib/recent';

const NOW = Date.UTC(2026, 11, 15, 12);
const t: Track = {
  name: 'Soft Spot',
  artist: 'keshi',
  album: 'Soft Spot',
  url: 'https://open.spotify.com/track/x',
  cover: null,
  preview: null,
  nowPlaying: false,
  playedAt: NOW,
};

test('since: minutes under an hour, at least 1', () => {
  expect(since(NOW - 30_000, NOW)).toBe('1m');
  expect(since(NOW - 59 * 60_000, NOW)).toBe('59m');
});

test('since: hours under a day, then days', () => {
  expect(since(NOW - 3 * 3_600_000, NOW)).toBe('3h');
  expect(since(NOW - 2 * 86_400_000, NOW)).toBe('2d');
});

test('whenLine: now playing, or last played with the time since', () => {
  expect(whenLine({ ...t, nowPlaying: true, playedAt: null }, NOW)).toBe('now playing');
  expect(whenLine({ ...t, playedAt: NOW - 3_600_000 }, NOW)).toBe('last played · 1h ago');
  expect(whenLine({ ...t, playedAt: null }, NOW)).toBe('last played');
});
