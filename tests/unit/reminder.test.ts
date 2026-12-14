import { describe, expect, test } from 'bun:test';
import worker from '../../worker/index';
import type { Env } from '../../worker/env';
import { daily, daysLeft, decide } from '../../worker/reminder';
import { expiresOn, SIGN_IN_DAYS } from '../../worker/spotify-auth';
import { readSpotify, saveSignIn, updateSpotify, type SpotifyRow } from '../../worker/spotify-store';
import { fakeD1 } from './fake-d1';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const AUTH = Date.UTC(2026, 11, 14, 12);
// The moment the sign-in has `n` whole days left.
const left = (n: number) => expiresOn(AUTH) - n * DAY;

const row = (over: Partial<SpotifyRow> = {}): SpotifyRow => ({
  refresh_token: 'rt',
  access_token: 'at',
  access_expires: 0,
  authorized_at: AUTH,
  user_id: 'd_majoryt',
  status: 'ok',
  last_error: null,
  last_emailed_at: null,
  broken_at: null,
  failing_since: null,
  ...over,
});

describe('daysLeft', () => {
  test('counts whole days to the end of the sign-in, rounded up', () => {
    expect(daysLeft(AUTH, AUTH)).toBe(SIGN_IN_DAYS);
    expect(daysLeft(AUTH, left(7))).toBe(7);
    expect(daysLeft(AUTH, left(7) + HOUR)).toBe(7);
    expect(daysLeft(AUTH, expiresOn(AUTH))).toBe(0);
  });
});

describe('decide', () => {
  test('15 days left is ok with no email', () => {
    expect(decide(row(), 'ok', left(15))).toEqual({ status: 'ok', email: null });
  });

  test('14, 7 and 1 days left are expiring, each with its email', () => {
    expect(decide(row(), 'ok', left(14)).email?.subject).toBe('danielwlam.com: Spotify sign-in runs out in 14 days');
    expect(decide(row({ last_emailed_at: left(14) }), 'ok', left(7)).email?.subject).toBe(
      'danielwlam.com: Spotify sign-in runs out in 7 days',
    );
    const one = decide(row({ last_emailed_at: left(7) }), 'ok', left(1));
    expect(one.status).toBe('expiring');
    expect(one.email?.subject).toBe('danielwlam.com: Spotify sign-in runs out in 1 day');
  });

  test('between thresholds, once emailed, nothing more is sent', () => {
    expect(decide(row({ last_emailed_at: left(14) }), 'ok', left(10))).toEqual({ status: 'expiring', email: null });
  });

  test('a missed day still sends the 7-day email the next day', () => {
    expect(decide(row({ last_emailed_at: left(14) }), 'ok', left(6)).email?.subject).toBe(
      'danielwlam.com: Spotify sign-in runs out in 6 days',
    );
  });

  test('0 days left with a working refresh stays expiring, no new email after the 1-day one', () => {
    expect(decide(row({ last_emailed_at: left(1) }), 'ok', left(0))).toEqual({ status: 'expiring', email: null });
  });

  test('a revoked refresh is broken with its own email', () => {
    const d = decide(row({ status: 'broken', broken_at: left(30), last_error: 'refresh 400 invalid_grant' }), 'revoked', left(30));
    expect(d.status).toBe('broken');
    expect(d.email?.subject).toBe('danielwlam.com: Spotify sign-in stopped working');
    expect(d.email?.text).toContain('refresh 400 invalid_grant');
  });

  test('a transient failure keeps the status and sends nothing new', () => {
    expect(decide(row({ status: 'expiring', last_emailed_at: left(7) }), 'transient', left(5))).toEqual({ status: 'expiring', email: null });
  });

  test('a transient failure still sends the expiry email it owes', () => {
    const d = decide(row({ failing_since: left(8) }), 'transient', left(7));
    expect(d.status).toBe('expiring');
    expect(d.email?.subject).toBe('danielwlam.com: Spotify sign-in runs out in 7 days');
  });

  test('a refresh failing for 3 days sends one email saying so', () => {
    const failing = row({ failing_since: left(40), last_error: 'refresh 401 invalid_client' });
    expect(decide(failing, 'transient', left(38)).email).toBeNull();
    const d = decide(failing, 'transient', left(37));
    expect(d.status).toBe('ok');
    expect(d.email?.subject).toBe("danielwlam.com: Spotify sign-in isn't refreshing");
    expect(d.email?.text).toContain('refresh 401 invalid_client');
    expect(d.email?.text).toContain('https://www.danielwlam.com/api/spotify/login');
    expect(d.email!.text + d.email!.subject).not.toMatch(/[–—]/);
    expect(decide({ ...failing, last_emailed_at: left(37) }, 'transient', left(30)).email).toBeNull();
  });

  test('after the failing email, the 14-day reminder still goes out', () => {
    const failing = row({ failing_since: left(40), last_emailed_at: left(37) });
    expect(decide(failing, 'transient', left(14)).email?.subject).toBe('danielwlam.com: Spotify sign-in runs out in 14 days');
  });

  test('at most one email in 23 hours, a broken one included', () => {
    expect(decide(row(), 'ok', left(14)).email).not.toBeNull();
    const justSent = row({ last_emailed_at: left(14) - 2 * HOUR, status: 'broken', broken_at: left(14) });
    expect(decide(justSent, 'ok', left(14)).email).toBeNull();
    expect(decide(justSent, 'ok', left(13)).email?.subject).toBe('danielwlam.com: Spotify sign-in stopped working');
  });

  test('bodies carry the date, the sign-in link and no long dashes', () => {
    const exp = decide(row(), 'ok', left(14)).email!;
    expect(exp.text).toContain('June 12, 2027');
    const broke = decide(row({ status: 'broken', broken_at: left(30) }), 'ok', left(30)).email!;
    expect(broke.text).toContain('May 13, 2027');
    for (const e of [exp, broke]) {
      expect(e.text).toContain('https://www.danielwlam.com/api/spotify/login');
      expect(e.text + e.subject).not.toMatch(/[–—]/);
    }
  });
});

describe('daily', () => {
  const sent: { to: string; from: string; subject: string; text: string }[] = [];
  function makeEnv(): Env {
    sent.length = 0;
    return {
      ASSETS: { fetch: async () => new Response('asset') },
      DB: fakeD1(),
      LISTEN_BRAINZ_USER: 'NoYume',
      SPOTIFY_CLIENT_ID: 'cid',
      SPOTIFY_CLIENT_SECRET: 'secret',
      SPOTIFY_USER_ID: 'd_majoryt',
      REMINDER_TO: 'me@example.com',
      EMAIL: { send: async (m) => void sent.push(m) },
    };
  }
  const tokens = (status = 200, body: unknown = { access_token: 'at2', expires_in: 3600 }) =>
    (async () => Response.json(body, { status })) as unknown as typeof fetch;
  async function signedIn(env: Env) {
    await saveSignIn(env.DB, { refresh_token: 'rt', access_token: 'at', access_expires: 0, user_id: 'd_majoryt' }, AUTH);
  }

  test('refreshes the token and, at 14 days, marks expiring and sends one email', async () => {
    const env = makeEnv();
    await signedIn(env);
    await daily(env, tokens(), left(14));
    const r = await readSpotify(env.DB);
    expect(r?.access_token).toBe('at2');
    expect(r?.status).toBe('expiring');
    expect(r?.last_emailed_at).toBe(left(14));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'me@example.com', from: 'site@danielwlam.com' });
  });

  test('a revoked refresh marks broken and sends the broken email once', async () => {
    const env = makeEnv();
    await signedIn(env);
    await daily(env, tokens(400, { error: 'invalid_grant' }), left(40));
    expect((await readSpotify(env.DB))?.status).toBe('broken');
    expect(sent.map((m) => m.subject)).toEqual(['danielwlam.com: Spotify sign-in stopped working']);
    await daily(env, tokens(400, { error: 'invalid_grant' }), left(39));
    expect(sent).toHaveLength(1);
  });

  test('sends the broken email once when a visitor request already marked it broken', async () => {
    const env = makeEnv();
    await signedIn(env);
    await updateSpotify(env.DB, { status: 'broken', broken_at: left(40) + HOUR, last_emailed_at: left(60) });
    let calls = 0;
    const counting = (async () => {
      calls++;
      return Response.json({});
    }) as unknown as typeof fetch;
    await daily(env, counting, left(39));
    expect(calls).toBe(0);
    expect(sent).toHaveLength(1);
    await daily(env, counting, left(38));
    expect(sent).toHaveLength(1);
  });

  test('no sign-in, or a fresh transient failure with no reminder due, sends nothing and changes no status', async () => {
    const env = makeEnv();
    await daily(env, tokens(), left(14));
    expect(sent).toHaveLength(0);
    await signedIn(env);
    await daily(env, tokens(503, {}), left(20));
    expect(sent).toHaveLength(0);
    expect((await readSpotify(env.DB))?.status).toBe('ok');
  });

  test('a refresh failing day after day sends the failing email on day 3, once', async () => {
    const env = makeEnv();
    await signedIn(env);
    for (const n of [40, 39, 38, 37, 36, 35]) await daily(env, tokens(401, { error: 'invalid_client' }), left(n));
    expect(sent.map((m) => m.subject)).toEqual(["danielwlam.com: Spotify sign-in isn't refreshing"]);
    expect((await readSpotify(env.DB))?.failing_since).toBe(left(40));
  });

  test('last_emailed_at is saved only after the send succeeds', async () => {
    const env = makeEnv();
    env.EMAIL = { send: async () => Promise.reject(new Error('E_RECIPIENT_NOT_ALLOWED')) };
    await signedIn(env);
    await expect(daily(env, tokens(), left(14))).rejects.toThrow();
    expect((await readSpotify(env.DB))?.last_emailed_at).toBeNull();
  });
});

describe('the scheduled handler', () => {
  test('runs the daily job inside waitUntil', async () => {
    const waits: Promise<unknown>[] = [];
    const env = { DB: fakeD1() } as unknown as Env;
    worker.scheduled({} as never, env, { waitUntil: (p: Promise<unknown>) => void waits.push(p) });
    expect(waits).toHaveLength(1);
    await waits[0];
  });
});
