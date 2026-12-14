import { describe, expect, test } from 'bun:test';
import { pickPreview, previewsFor, searchTerm } from '../../worker/previews';
import { ensureMusicTables } from '../../worker/spotify-store';
import { fakeD1 } from './fake-d1';

const NOW = Date.UTC(2026, 11, 14, 12);
const DAY = 86_400_000;

// Shaped like the iTunes Search API's results.
const result = (artistName: string, previewUrl?: string) => ({
  wrapperType: 'track',
  kind: 'song',
  artistName,
  trackName: 'Drowning',
  ...(previewUrl ? { previewUrl } : {}),
});
const itunes = (...results: unknown[]) => ({ resultCount: results.length, results });

function fakeFetch(answer: (url: string) => Response | Promise<Response>) {
  const urls: string[] = [];
  const fn = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return answer(String(input));
  }) as typeof fetch;
  return { fn, urls };
}

async function db() {
  const d = fakeD1();
  await ensureMusicTables(d);
  return d;
}
const song = (key: string) => ({ key, artist: 'WOODZ', name: 'Drowning' });

describe('searchTerm', () => {
  test('is the first artist and the title', () => {
    expect(searchTerm('WOODZ', 'Drowning')).toBe('WOODZ Drowning');
    expect(searchTerm('VXLLAIN, VØJ, Narvent', 'Distant Echoes')).toBe('VXLLAIN Distant Echoes');
  });

  test('drops a trailing slowed, sped up or remaster part', () => {
    for (const title of ['Song - Slowed', 'Song (slowed + reverb)', 'Song (Sped Up)', 'Song - Remastered 2011', 'Song [Remaster]']) {
      expect(searchTerm('A', title)).toBe('A Song');
    }
  });

  test('keeps a title that only contains the word elsewhere', () => {
    expect(searchTerm('A', 'Slowed Down Love')).toBe('A Slowed Down Love');
    expect(searchTerm('A', 'Song (Live)')).toBe('A Song (Live)');
  });
});

describe('pickPreview', () => {
  test('takes the first result with a preview by the first artist', () => {
    const json = itunes(
      result('WOODZ'),
      result('Someone Else', 'https://audio-ssl.itunes.apple.com/other.m4a'),
      result('woodz & Friend', 'https://audio-ssl.itunes.apple.com/drowning.m4a'),
      result('WOODZ', 'https://audio-ssl.itunes.apple.com/later.m4a'),
    );
    expect(pickPreview(json, 'WOODZ, Friend')).toBe('https://audio-ssl.itunes.apple.com/drowning.m4a');
  });

  test('is null with no match or a malformed body', () => {
    expect(pickPreview(itunes(), 'WOODZ')).toBeNull();
    expect(pickPreview(itunes(result('Someone Else', 'https://x/y.m4a')), 'WOODZ')).toBeNull();
    expect(pickPreview({}, 'WOODZ')).toBeNull();
    expect(pickPreview(null, 'WOODZ')).toBeNull();
  });
});

describe('previewsFor', () => {
  const found = () => Response.json(itunes(result('WOODZ', 'https://audio-ssl.itunes.apple.com/d.m4a')));

  test('a miss asks Apple once and caches the answer', async () => {
    const d = await db();
    const f = fakeFetch(found);
    expect(await previewsFor(d, f.fn, [song('sp1')], NOW)).toEqual(['https://audio-ssl.itunes.apple.com/d.m4a']);
    const u = new URL(f.urls[0]);
    expect(u.origin + u.pathname).toBe('https://itunes.apple.com/search');
    expect(u.searchParams.get('term')).toBe('WOODZ Drowning');
    expect(u.searchParams.get('entity')).toBe('song');
    expect(u.searchParams.get('limit')).toBe('5');
    expect(await previewsFor(d, f.fn, [song('sp1')], NOW + DAY)).toEqual(['https://audio-ssl.itunes.apple.com/d.m4a']);
    expect(f.urls.length).toBe(1);
  });

  test('a cached null is kept for 30 days, then asked again', async () => {
    const d = await db();
    const none = fakeFetch(() => Response.json(itunes()));
    expect(await previewsFor(d, none.fn, [song('sp1')], NOW)).toEqual([null]);
    expect(await previewsFor(d, none.fn, [song('sp1')], NOW + 29 * DAY)).toEqual([null]);
    expect(none.urls.length).toBe(1);
    const later = fakeFetch(found);
    expect(await previewsFor(d, later.fn, [song('sp1')], NOW + 31 * DAY)).toEqual(['https://audio-ssl.itunes.apple.com/d.m4a']);
    expect(later.urls.length).toBe(1);
  });

  test('looks up at most 10 songs per call; the rest answer null', async () => {
    const d = await db();
    const f = fakeFetch(found);
    const songs = Array.from({ length: 12 }, (_, i) => song(`sp${i}`));
    const out = await previewsFor(d, f.fn, songs, NOW);
    expect(f.urls.length).toBe(10);
    expect(out.slice(0, 10).every((u) => u === 'https://audio-ssl.itunes.apple.com/d.m4a')).toBe(true);
    expect(out.slice(10)).toEqual([null, null]);
    // The two left over were never cached, so the next call asks for them.
    await previewsFor(d, f.fn, songs, NOW);
    expect(f.urls.length).toBe(12);
  });

  test("Apple's 429, a 500, a non-JSON body and a network error give null and cache nothing", async () => {
    for (const answer of [
      () => new Response('slow down', { status: 429 }),
      () => new Response('down', { status: 500 }),
      () => new Response('<html>', { status: 200 }),
      () => {
        throw new TypeError('network');
      },
    ]) {
      const d = await db();
      expect(await previewsFor(d, fakeFetch(answer).fn, [song('sp1')], NOW)).toEqual([null]);
      const again = fakeFetch(found);
      expect(await previewsFor(d, again.fn, [song('sp1')], NOW)).toEqual(['https://audio-ssl.itunes.apple.com/d.m4a']);
      expect(again.urls.length).toBe(1);
    }
  });
});
