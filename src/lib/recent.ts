// Time labels for the log page's Recent music (spec 5.3).
import type { Track } from './api-types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** How long ago a play was: 5m under an hour (at least 1m), 3h under a day, then 2d. */
export function since(playedAt: number, now: number): string {
  const ago = Math.max(0, now - playedAt);
  if (ago < HOUR) return `${Math.max(1, Math.round(ago / MIN))}m`;
  if (ago < DAY) return `${Math.round(ago / HOUR)}h`;
  return `${Math.round(ago / DAY)}d`;
}

/** The big song's first line. */
export function whenLine(t: Track, now: number): string {
  if (t.nowPlaying) return 'now playing';
  return t.playedAt == null ? 'last played' : `last played · ${since(t.playedAt, now)} ago`;
}
