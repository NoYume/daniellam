// D1 tables for the music: one row holding the Spotify sign-in, and the cache
// of Apple previews. The sign-in row is a credential, so nothing outside the
// Worker ever sees its columns.
import type { D1Like } from './env';

export type SpotifyStatus = 'ok' | 'expiring' | 'broken';

export type SpotifyRow = {
  refresh_token: string;
  access_token: string;
  /** When the access token runs out, in ms. */
  access_expires: number;
  /** When Daniel last signed in, in ms; the 6 months count from here. */
  authorized_at: number;
  user_id: string;
  status: SpotifyStatus;
  last_error: string | null;
  last_emailed_at: number | null;
  broken_at: number | null;
  /** When refreshes started failing for a reason other than invalid_grant, in ms. */
  failing_since: number | null;
};

const COLUMNS = new Set<keyof SpotifyRow>([
  'refresh_token',
  'access_token',
  'access_expires',
  'authorized_at',
  'user_id',
  'status',
  'last_error',
  'last_emailed_at',
  'broken_at',
  'failing_since',
]);

// Once per Worker instance and database; a failure is forgotten so the next
// request tries again.
const ready = new WeakMap<D1Like, Promise<void>>();

export function ensureMusicTables(db: D1Like): Promise<void> {
  let p = ready.get(db);
  if (!p) {
    p = db
      .batch([
        db.prepare(
          'CREATE TABLE IF NOT EXISTS spotify (id INTEGER PRIMARY KEY CHECK (id = 1), refresh_token TEXT NOT NULL, access_token TEXT NOT NULL, access_expires INTEGER NOT NULL, authorized_at INTEGER NOT NULL, user_id TEXT NOT NULL, status TEXT NOT NULL, last_error TEXT, last_emailed_at INTEGER, broken_at INTEGER, failing_since INTEGER)',
        ),
        db.prepare('CREATE TABLE IF NOT EXISTS previews (key TEXT PRIMARY KEY, url TEXT, checked_at INTEGER NOT NULL)'),
      ])
      .then(() => undefined);
    p.catch(() => ready.delete(db));
    ready.set(db, p);
  }
  return p;
}

export async function readSpotify(db: D1Like): Promise<SpotifyRow | null> {
  await ensureMusicTables(db);
  return db
    .prepare(
      'SELECT refresh_token, access_token, access_expires, authorized_at, user_id, status, last_error, last_emailed_at, broken_at, failing_since FROM spotify WHERE id = 1',
    )
    .first<SpotifyRow>();
}

/** Changes the given columns of the one row; a name outside SpotifyRow throws. */
export async function updateSpotify(db: D1Like, fields: Partial<SpotifyRow>): Promise<void> {
  const keys = Object.keys(fields) as (keyof SpotifyRow)[];
  if (!keys.length) return;
  for (const k of keys) if (!COLUMNS.has(k)) throw new Error(`not a spotify column: ${k}`);
  await ensureMusicTables(db);
  await db
    .prepare(`UPDATE spotify SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`)
    .bind(...keys.map((k) => fields[k] ?? null))
    .run();
}

/** A fresh sign-in: the 6 months start again; the last email's time is kept. */
export async function saveSignIn(
  db: D1Like,
  t: { refresh_token: string; access_token: string; access_expires: number; user_id: string },
  now: number,
): Promise<void> {
  await ensureMusicTables(db);
  await db
    .prepare(
      `INSERT INTO spotify (id, refresh_token, access_token, access_expires, authorized_at, user_id, status, last_error, broken_at, failing_since)
       VALUES (1, ?, ?, ?, ?, ?, 'ok', NULL, NULL, NULL)
       ON CONFLICT (id) DO UPDATE SET refresh_token = excluded.refresh_token, access_token = excluded.access_token,
         access_expires = excluded.access_expires, authorized_at = excluded.authorized_at, user_id = excluded.user_id,
         status = 'ok', last_error = NULL, broken_at = NULL, failing_since = NULL`,
    )
    .bind(t.refresh_token, t.access_token, t.access_expires, now, t.user_id)
    .run();
}

/**
 * A good refresh. A working token means the sign-in isn't broken, even if a
 * racing request marked it so after sending an already rotated token.
 */
export async function saveRefresh(
  db: D1Like,
  t: { access_token: string; access_expires: number; refresh_token?: string },
): Promise<void> {
  await ensureMusicTables(db);
  await db
    .prepare(
      `UPDATE spotify SET access_token = ?, access_expires = ?, refresh_token = COALESCE(?, refresh_token),
         last_error = NULL, failing_since = NULL, broken_at = NULL,
         status = CASE WHEN status = 'broken' THEN 'ok' ELSE status END
       WHERE id = 1`,
    )
    .bind(t.access_token, t.access_expires, t.refresh_token ?? null)
    .run();
}

/** A refresh that failed for a passing reason; failing_since keeps the first one. */
export async function noteFailure(db: D1Like, error: string, now: number): Promise<void> {
  await ensureMusicTables(db);
  await db
    .prepare('UPDATE spotify SET last_error = ?, failing_since = COALESCE(failing_since, ?) WHERE id = 1')
    .bind(error, now)
    .run();
}

/**
 * Marks the sign-in broken, but only while the stored refresh token is still
 * `sent`: if another request rotated it first, nothing changes.
 */
export async function markBroken(db: D1Like, sent: string, error: string, now: number): Promise<void> {
  await ensureMusicTables(db);
  await db
    .prepare(
      "UPDATE spotify SET status = 'broken', broken_at = COALESCE(broken_at, ?), last_error = ? WHERE id = 1 AND refresh_token = ?",
    )
    .bind(now, error, sent)
    .run();
}
