// The visitor count: one D1 row holding the count and the latest visit's
// city, country and time. No IPs, nothing else.
import type { Previous, Visit } from '../src/lib/api-types';
import type { D1Like } from './env';

type Row = { city: string | null; country: string | null; at: number | null };

// Once per Worker instance and database; a failure is forgotten so the next
// request tries again.
const ready = new WeakMap<D1Like, Promise<void>>();

export function ensureTable(db: D1Like): Promise<void> {
  let p = ready.get(db);
  if (!p) {
    p = db
      .batch([
        db.prepare(
          'CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY CHECK (id = 1), count INTEGER NOT NULL, city TEXT, country TEXT, at INTEGER)',
        ),
        db.prepare('INSERT OR IGNORE INTO visits (id, count) VALUES (1, 0)'),
      ])
      .then(() => undefined);
    p.catch(() => ready.delete(db));
    ready.set(db, p);
  }
  return p;
}

const previous = (row: Row | undefined | null): Previous | null =>
  row && row.at != null ? { city: row.city, country: row.country, at: row.at } : null;

export async function recordVisit(
  db: D1Like,
  city: string | null,
  country: string | null,
  now: number,
): Promise<Visit> {
  await ensureTable(db);
  // One batch is one transaction, so two visits at once can't lose a count.
  const [before, after] = await db.batch<Row & { count: number }>([
    db.prepare('SELECT city, country, at FROM visits WHERE id = 1'),
    db
      .prepare('UPDATE visits SET count = count + 1, city = ?, country = ?, at = ? WHERE id = 1 RETURNING count')
      .bind(city, country, now),
  ]);
  return { count: after.results[0].count, previous: previous(before.results[0]) };
}

export async function readVisit(db: D1Like): Promise<Visit> {
  await ensureTable(db);
  const row = await db.prepare('SELECT count, city, country, at FROM visits WHERE id = 1').first<Row & { count: number }>();
  return { count: row?.count ?? 0, previous: previous(row) };
}
