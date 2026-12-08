import { expect, test } from 'bun:test';
import type { Raw } from '../../scripts/lib/film';
import { applyLook } from '../../scripts/lib/fuji';
import { FILM_LOOKS, gradedFile } from '../../src/lib/shots';

/** One-pixel-per-color image. */
function img(...colors: [number, number, number][]): Raw {
  return { data: new Uint8Array(colors.flat()), width: colors.length, height: 1, channels: 3 };
}

function rgb(out: Raw, i = 0): [number, number, number] {
  return [out.data[i * 3], out.data[i * 3 + 1], out.data[i * 3 + 2]];
}

/** OKLab chroma and hue (degrees) of an 8-bit sRGB color. */
function lch([r, g, b]: [number, number, number]): { C: number; h: number } {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { C: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

const GRADED = FILM_LOOKS.filter((l) => l !== 'none');

test('none copies the photo unchanged, and no look touches its input', () => {
  const src = img([200, 120, 60], [10, 20, 30]);
  expect(Array.from(applyLook(src, 'none').data)).toEqual([200, 120, 60, 10, 20, 30]);
  for (const look of GRADED) applyLook(src, look);
  expect(Array.from(src.data)).toEqual([200, 120, 60, 10, 20, 30]);
});

test.each(GRADED)('%s keeps a mid gray close to neutral', (look) => {
  const [r, g, b] = rgb(applyLook(img([128, 128, 128]), look));
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(8);
});

test.each(GRADED)('%s mutes a saturated orange', (look) => {
  const orange: [number, number, number] = [230, 90, 30];
  expect(lch(rgb(applyLook(img(orange), look))).C).toBeLessThan(lch(orange).C);
});

test.each(GRADED)('%s pulls purple toward blue and mutes it', (look) => {
  const purple: [number, number, number] = [150, 60, 200];
  const before = lch(purple);
  const after = lch(rgb(applyLook(img(purple), look)));
  expect(after.h).toBeLessThan(before.h - 10);
  expect(after.C).toBeLessThan(before.C * 0.8);
});

test('Eterna flattens contrast and lifts black; Classic Neg adds contrast', () => {
  const spread = (out: Raw) => out.data[3] - out.data[0];
  const grays = img([64, 64, 64], [192, 192, 192]);
  expect(spread(applyLook(grays, 'eterna'))).toBeLessThan(spread(grays));
  expect(spread(applyLook(grays, 'classic-neg'))).toBeGreaterThan(spread(grays));
  const black = rgb(applyLook(img([0, 0, 0]), 'eterna'));
  expect((black[0] + black[1] + black[2]) / 3).toBeGreaterThan(8);
});

test('gradedFile points a Shots photo at its graded copy, and leaves other paths alone', () => {
  expect(gradedFile('../assets/shots/kyoto/3803.jpg')).toBe('../generated/shots/kyoto/3803.jpg');
  expect(gradedFile('../assets/about/headshot.png')).toBe('../assets/about/headshot.png');
});
