// The daily job: refresh the Spotify sign-in (which also proves it still
// works), keep its status, and email Daniel before it runs out, once it
// breaks, or once refreshes have failed for 3 days. At most one email in 23
// hours.
import type { Env } from './env';
import { expiresOn, longDate, refreshAccess } from './spotify-auth';
import { readSpotify, updateSpotify, type SpotifyRow, type SpotifyStatus } from './spotify-store';

const DAY = 86_400_000;
const MIN_GAP = 23 * 3_600_000;
const EXPIRING_DAYS = 14;
const FAILING_DAYS = 3;
const LOGIN = 'https://www.danielwlam.com/api/spotify/login';
const FROM = 'site@danielwlam.com';

export type Email = { subject: string; text: string };

/** Whole days until the sign-in runs out, rounded up. */
export const daysLeft = (authorizedAt: number, now: number): number => Math.ceil((expiresOn(authorizedAt) - now) / DAY);

// Emails go out at 14, 7 and 1 days left: once per threshold, even if the job
// skipped the exact day.
const threshold = (d: number): number | null => (d <= 1 ? 1 : d <= 7 ? 7 : d <= EXPIRING_DAYS ? 14 : null);

function expiringEmail(row: SpotifyRow, d: number): Email {
  const when = d <= 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`;
  return {
    subject: `danielwlam.com: Spotify sign-in runs out ${when}`,
    text: `The site's Spotify sign-in runs out on ${longDate(expiresOn(row.authorized_at))}. Sign in again at ${LOGIN} and it lasts another 6 months. Until then nothing changes on the site.`,
  };
}

function brokenEmail(row: SpotifyRow, now: number): Email {
  const why = row.last_error ? ` (${row.last_error})` : '';
  return {
    subject: 'danielwlam.com: Spotify sign-in stopped working',
    text: `The site's Spotify sign-in stopped working on ${longDate(row.broken_at ?? now)}${why}. The music line has switched to ListenBrainz. Sign in again at ${LOGIN} to switch it back.`,
  };
}

function failingEmail(row: SpotifyRow): Email {
  const why = row.last_error ? ` (${row.last_error})` : '';
  return {
    subject: "danielwlam.com: Spotify sign-in isn't refreshing",
    text: `The site's Spotify sign-in hasn't refreshed since ${longDate(row.failing_since ?? 0)}${why}, so the music line is on ListenBrainz. Sign in again at ${LOGIN}. If that fails too, check the app's client secret in Spotify's dashboard against the Worker's SPOTIFY_CLIENT_SECRET. The sign-in runs out on ${longDate(expiresOn(row.authorized_at))}.`,
  };
}

/** The row's next status and the email to send, if any. `row` is read after the refresh. */
export function decide(
  row: SpotifyRow,
  refresh: 'ok' | 'revoked' | 'transient',
  now: number,
): { status: SpotifyStatus; email: Email | null } {
  const tooSoon = row.last_emailed_at != null && now - row.last_emailed_at < MIN_GAP;
  if (refresh === 'revoked' || row.status === 'broken') {
    const brokeAt = row.broken_at ?? now;
    const owed = row.last_emailed_at == null || row.last_emailed_at < brokeAt;
    return { status: 'broken', email: owed && !tooSoon ? brokenEmail(row, now) : null };
  }
  const d = daysLeft(row.authorized_at, now);
  const status: SpotifyStatus = d <= EXPIRING_DAYS ? 'expiring' : 'ok';
  if (tooSoon) return { status, email: null };
  // A refresh failing for another reason (a changed secret, a long outage)
  // gets one email once it has lasted FAILING_DAYS.
  if (refresh === 'transient' && row.failing_since != null) {
    const due = row.failing_since + FAILING_DAYS * DAY;
    if (now >= due && (row.last_emailed_at == null || row.last_emailed_at < due)) return { status, email: failingEmail(row) };
  }
  // The expiry reminders count from the sign-in alone, whatever the refresh did.
  const t = threshold(d);
  const lastT = row.last_emailed_at == null ? null : threshold(daysLeft(row.authorized_at, row.last_emailed_at));
  return { status, email: t != null && t !== lastT ? expiringEmail(row, d) : null };
}

export async function daily(env: Env, fetcher: typeof fetch, now: number): Promise<void> {
  const before = await readSpotify(env.DB);
  if (!before) return;
  let refresh: 'ok' | 'revoked' | 'transient' = 'ok';
  // A broken sign-in can't be refreshed; only a new sign-in fixes it.
  if (before.status !== 'broken') {
    const r = await refreshAccess(env, fetcher, before, now);
    refresh = r.ok ? 'ok' : r.kind;
  }
  const row = (await readSpotify(env.DB)) ?? before;
  const { status, email } = decide(row, refresh, now);
  if (status !== row.status) await updateSpotify(env.DB, { status });
  if (email && env.EMAIL) {
    await env.EMAIL.send({ to: env.REMINDER_TO, from: FROM, ...email });
    await updateSpotify(env.DB, { last_emailed_at: now });
  }
}
