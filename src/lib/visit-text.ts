// The footer's visitor line, in words.
import type { Visit } from './api-types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** How long ago, from a duration in ms. A negative one (clock skew) is "just now". */
export function timeAgo(ms: number): string {
  if (ms < MIN) return 'just now';
  if (ms < HOUR) return `${Math.floor(ms / MIN)}m ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h ago`;
  return `${Math.floor(ms / DAY)}d ago`;
}

export function visitText(v: Visit, now: number): string {
  const you = `you're visitor no. ${v.count.toLocaleString('en-US')}`;
  const p = v.previous;
  if (!p) return you;
  const place = [p.city, p.country].filter(Boolean).join(', ').toLowerCase();
  return `${you} · someone was here ${timeAgo(now - p.at)}${place ? ` from ${place}` : ''}`;
}
