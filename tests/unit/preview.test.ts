import { describe, expect, test } from 'bun:test';
import { BANDS, bandScales, newLevels } from '../../src/scripts/preview';

const binHz = 48000 / 1024;

function bins(loud: Record<number, number> = {}): Uint8Array {
  const b = new Uint8Array(512);
  for (const [band, v] of Object.entries(loud)) {
    // Only the bins no neighboring band reads: the bands share the bins at their edges.
    const k = Number(band);
    const [lo, hi] = BANDS[k];
    const from = k > 0 ? Math.ceil(BANDS[k - 1][1] / binHz) + 1 : 1;
    const to = k < BANDS.length - 1 ? Math.floor(BANDS[k + 1][0] / binHz) - 1 : Math.ceil(hi / binHz);
    for (let i = Math.max(from, Math.floor(lo / binHz)); i <= to; i++) b[i] = v;
  }
  return b;
}

const close = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i], 6));

describe('bandScales', () => {
  test('silence holds every bar at 0.18', () => {
    const levels = newLevels();
    for (let i = 0; i < 3; i++) close(bandScales(bins(), binHz, levels), [0.18, 0.18, 0.18, 0.18]);
  });

  test('after silence, a loud bass frame lifts only the first bar to 1', () => {
    const levels = newLevels();
    bandScales(bins(), binHz, levels);
    close(bandScales(bins({ 0: 200 }), binHz, levels), [1, 0.18, 0.18, 0.18]);
  });

  test('a bar falls back more slowly than it rose', () => {
    const levels = newLevels();
    bandScales(bins(), binHz, levels);
    bandScales(bins({ 0: 200 }), binHz, levels);
    const s = bandScales(bins(), binHz, levels);
    expect(s[0]).toBeCloseTo(0.801, 3);
    close(s.slice(1), [0.18, 0.18, 0.18]);
  });

  test('a steady tone settles back down', () => {
    const levels = newLevels();
    bandScales(bins(), binHz, levels);
    let s: number[] = [];
    for (let i = 0; i < 400; i++) s = bandScales(bins({ 0: 200 }), binHz, levels);
    expect(s[0]).toBeLessThan(0.3);
  });

  test('scales stay between 0.18 and 1 on random input', () => {
    const levels = newLevels();
    for (let i = 0; i < 500; i++) {
      const b = new Uint8Array(512).map(() => Math.floor(Math.random() * 256));
      for (const v of bandScales(b, binHz, levels)) {
        expect(v).toBeGreaterThanOrEqual(0.18);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});
