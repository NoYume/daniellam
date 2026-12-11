import { describe, expect, test } from 'bun:test';
import { readVisit, recordVisit } from '../../worker/visits';
import { fakeD1 } from './fake-d1';

const stored = (d: ReturnType<typeof fakeD1>) =>
  (d.db.query('SELECT count FROM visits WHERE id = 1').get() as { count: number }).count;

describe('visits in D1', () => {
  test('the first visit is no. 1 with no one before it', async () => {
    expect(await recordVisit(fakeD1(), 'Tokyo', 'JP', 1000)).toEqual({ count: 1, previous: null });
  });

  test('a visit names the one before it', async () => {
    const d = fakeD1();
    await recordVisit(d, 'Tokyo', 'JP', 1000);
    expect(await recordVisit(d, 'Austin', 'US', 2000)).toEqual({
      count: 2,
      previous: { city: 'Tokyo', country: 'JP', at: 1000 },
    });
  });

  test('a visit with no city stores null', async () => {
    const d = fakeD1();
    await recordVisit(d, null, 'US', 1000);
    const next = await recordVisit(d, 'Austin', 'US', 2000);
    expect(next.previous).toEqual({ city: null, country: 'US', at: 1000 });
  });

  test('reading changes nothing', async () => {
    const d = fakeD1();
    await recordVisit(d, 'Tokyo', 'JP', 1000);
    await recordVisit(d, 'Austin', 'US', 2000);
    expect(await readVisit(d)).toEqual({ count: 2, previous: { city: 'Austin', country: 'US', at: 2000 } });
    expect(stored(d)).toBe(2);
  });

  test('reading an empty table gives count 0', async () => {
    expect(await readVisit(fakeD1())).toEqual({ count: 0, previous: null });
  });

  test('20 visits at once lose no count', async () => {
    const d = fakeD1();
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => recordVisit(d, 'Austin', 'US', i)));
    expect(stored(d)).toBe(20);
    expect(all.map((v) => v.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
});
