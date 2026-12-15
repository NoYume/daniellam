// The shared preview player: one 30-second Apple preview at a time, with four bars
// that follow the music. The hero uses it now and the log page will too.

/** Four frequency bands, low to high, in Hz: one per bar, so the left bar jumps on the bass. */
export const BANDS: readonly (readonly [number, number])[] = [
  [40, 160],
  [160, 600],
  [600, 2400],
  [2400, 9000],
];

export interface Level {
  peak: number;
  floor: number;
  show: number;
}

export function newLevels(): Level[] {
  return BANDS.map(() => ({ peak: 1, floor: 255, show: 0 }));
}

/**
 * One frame of the bars: each band's loudness, scaled to that band's own recent range
 * so quiet highs still move. Bars rise at once and fall back more slowly.
 * `binHz` is the analyser's sample rate over its FFT size. Returns four scales from 0.18 to 1.
 */
export function bandScales(bins: Uint8Array, binHz: number, levels: Level[]): number[] {
  return BANDS.map(([lo, hi], k) => {
    let sum = 0;
    let n = 0;
    for (let i = Math.max(1, Math.floor(lo / binHz)); i <= Math.ceil(hi / binHz); i++) {
      sum += bins[i];
      n++;
    }
    const v = sum / n;
    const L = levels[k];
    L.peak = Math.max(v, L.peak * 0.992, 1);
    L.floor = Math.min(v, L.floor + 0.6);
    const x = Math.max(0, Math.min(1, (v - L.floor) / Math.max(40, L.peak - L.floor)));
    L.show = x > L.show ? x : L.show * 0.82 + x * 0.18;
    return 0.18 + 0.82 * Math.pow(L.show, 1.4);
  });
}
