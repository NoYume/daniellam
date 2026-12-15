// 30-second previews from Apple's iTunes Search API, since Spotify no longer
// gives new apps one. Each song is looked up once and the answer cached in D1;
// a song Apple doesn't have is asked about again after 30 days.
import type { D1Like } from './env';
import { ensureMusicTables } from './spotify-store';

const RETRY_NULL_AFTER = 30 * 86_400_000;
const MAX_LOOKUPS = 10;
// A trailing " - ...", "(...)" or "[...]" part of a title.
const TRAILING = /\s*(?:-\s+[^-]+|\([^()]*\)|\[[^[\]]*\])\s*$/;
const EDIT = /slowed|sped up|remaster/i;

const firstArtist = (artist: string): string => artist.split(', ')[0].trim();

/** The search: the first artist and the title, without a slowed, sped up or remaster tag. */
export function searchTerm(artist: string, name: string): string {
  let title = name.trim();
  for (let m = title.match(TRAILING); m && EDIT.test(m[0]); m = title.match(TRAILING)) {
    title = title.slice(0, m.index).trim();
  }
  return `${firstArtist(artist)} ${title}`;
}

/** The first result with a preview whose artist contains the song's first artist. */
export function pickPreview(json: unknown, artist: string): string | null {
  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return null;
  const want = firstArtist(artist).toLowerCase();
  for (const r of results as { artistName?: unknown; previewUrl?: unknown }[]) {
    if (typeof r?.previewUrl !== 'string' || typeof r.artistName !== 'string') continue;
    if (r.artistName.toLowerCase().includes(want)) return r.previewUrl;
  }
  return null;
}

// undefined when Apple couldn't answer, so nothing is cached.
async function lookUp(fetcher: typeof fetch, artist: string, name: string): Promise<string | null | undefined> {
  const q = new URLSearchParams({ term: searchTerm(artist, name), entity: 'song', limit: '5' });
  try {
    const res = await fetcher(`https://itunes.apple.com/search?${q}`);
    if (!res.ok) return undefined;
    return pickPreview(await res.json(), artist);
  } catch {
    return undefined;
  }
}

/** Each song's preview URL or null, in order. `key` is the Spotify id, or "artist|title" lowercased. */
export async function previewsFor(
  db: D1Like,
  fetcher: typeof fetch,
  songs: { key: string; artist: string; name: string }[],
  now: number,
): Promise<(string | null)[]> {
  if (!songs.length) return [];
  await ensureMusicTables(db);
  const keys = [...new Set(songs.map((s) => s.key))];
  const { results } = await db
    .prepare(`SELECT key, url, checked_at FROM previews WHERE key IN (${keys.map(() => '?').join(', ')})`)
    .bind(...keys)
    .all<{ key: string; url: string | null; checked_at: number }>();
  const known = new Map<string, string | null>();
  for (const r of results) {
    if (r.url != null || now - r.checked_at < RETRY_NULL_AFTER) known.set(r.key, r.url);
  }

  const misses = songs.filter((s, i) => !known.has(s.key) && songs.findIndex((o) => o.key === s.key) === i).slice(0, MAX_LOOKUPS);
  const answers = await Promise.all(misses.map((s) => lookUp(fetcher, s.artist, s.name)));
  const writes = [];
  for (const [i, s] of misses.entries()) {
    const url = answers[i];
    if (url === undefined) continue;
    known.set(s.key, url);
    writes.push(db.prepare('INSERT OR REPLACE INTO previews (key, url, checked_at) VALUES (?, ?, ?)').bind(s.key, url, now));
  }
  if (writes.length) await db.batch(writes);
  return songs.map((s) => known.get(s.key) ?? null);
}
