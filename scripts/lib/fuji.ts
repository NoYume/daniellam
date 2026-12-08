// Film looks for the Shots photos, after Fujifilm's film simulations. Fujifilm
// doesn't publish how its simulations work, so these are approximations built
// the way photographers recreate them: a tone curve on lightness, chroma and hue
// changes per hue band, and a tint in the shadows and the highlights. All of it
// runs in OKLab, so a change to lightness doesn't shift hue.
import { FILM_LOOKS, type FilmLook } from '../../src/lib/shots';
import { smoothstep, type Raw } from './film';

export const LOOKS = FILM_LOOKS;
export type Look = FilmLook;

interface Band {
  /** OKLab hue at the band's center, in degrees (red 29, yellow 110, green 142, blue 264, purple 320). */
  hue: number;
  /** Half-width in degrees; the effect fades out over it. */
  width: number;
  chroma?: number;
  /** Hue change in degrees at the band's center. */
  shift?: number;
  /** Lightness change at the band's center, scaled by the pixel's chroma. */
  light?: number;
}

interface Recipe {
  /** Positive adds an S-curve, negative flattens. */
  contrast: number;
  /** Where black and white land, in OKLab lightness (0.16 is about rgb 14). */
  black: number;
  white: number;
  chroma: number;
  bands: Band[];
  /** OKLab a/b tint, weighted toward dark and bright pixels. */
  shadow: [number, number];
  highlight: [number, number];
}

// Every look pulls purple toward blue and lowers its chroma: the site has no purple.
const PURPLE: Band = { hue: 320, width: 45, chroma: 0.6, shift: -22 };

const RECIPES: Record<Exclude<Look, 'none'>, Recipe> = {
  // Muted color, deeper shadows, soft highlights, cyan-leaning blue skies, olive greens.
  'classic-chrome': {
    contrast: 0.22,
    black: 0.06,
    white: 0.97,
    chroma: 0.8,
    bands: [
      { hue: 29, width: 35, chroma: 0.88, shift: 4 },
      { hue: 130, width: 40, chroma: 0.75, shift: -10 },
      { hue: 255, width: 40, chroma: 0.92, shift: -8, light: -0.25 },
      PURPLE,
    ],
    shadow: [-0.006, -0.009],
    highlight: [0.002, 0.006],
  },
  // Flat and quiet, like motion-picture film: low contrast, lifted blacks, low chroma.
  eterna: {
    contrast: -0.3,
    black: 0.16,
    white: 0.95,
    chroma: 0.66,
    bands: [
      { hue: 29, width: 35, chroma: 0.9 },
      { hue: 130, width: 40, chroma: 0.8, shift: 8 },
      { hue: 255, width: 40, chroma: 0.95, shift: -5 },
      PURPLE,
    ],
    shadow: [-0.01, -0.008],
    highlight: [0.001, 0.007],
  },
  // Hard contrast, teal shadows, warm highlights, greens toward cyan.
  'classic-neg': {
    contrast: 0.38,
    black: 0,
    white: 0.98,
    chroma: 0.9,
    bands: [
      { hue: 29, width: 35, chroma: 1, shift: 6 },
      { hue: 130, width: 40, chroma: 0.78, shift: 16 },
      { hue: 255, width: 40, chroma: 0.95, shift: -12 },
      PURPLE,
    ],
    shadow: [-0.016, -0.012],
    highlight: [0.004, 0.015],
  },
};

const TO_LINEAR = new Float64Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function toByte(x: number): number {
  const c = x <= 0 ? 0 : x >= 1 ? 1 : x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  return Math.round(c * 255);
}

/** The signed distance between two hues, in degrees, -180..180. */
function hueDistance(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

/** Applies one look. Returns a new image; 'none' returns a copy. */
export function applyLook(img: Raw, look: Look): Raw {
  const out: Raw = { data: new Uint8Array(img.data), width: img.width, height: img.height, channels: 3 };
  if (look === 'none') return out;
  const r = RECIPES[look];
  const d = out.data;
  for (let i = 0; i < d.length; i += 3) {
    // sRGB to OKLab.
    const lr = TO_LINEAR[d[i]], lg = TO_LINEAR[d[i + 1]], lb = TO_LINEAR[d[i + 2]];
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    let L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

    let C = Math.hypot(a, b);
    let h = (Math.atan2(b, a) * 180) / Math.PI;
    let chroma = r.chroma;
    let shift = 0;
    let light = 0;
    for (const band of r.bands) {
      const t = 1 - Math.min(1, Math.abs(hueDistance(h, band.hue)) / band.width);
      if (t <= 0) continue;
      const w = t * t * (3 - 2 * t);
      chroma *= 1 + ((band.chroma ?? 1) - 1) * w;
      shift += (band.shift ?? 0) * w;
      light += (band.light ?? 0) * w;
    }
    h += shift;
    // Saturated colors in a band carry its lightness change; grays don't.
    L += light * Math.min(C, 0.2);

    const curved = L + r.contrast * (smoothstep(0, 1, L) - L);
    L = r.black + (r.white - r.black) * curved;
    C *= chroma;

    const ws = (1 - smoothstep(0, 0.5, L)) ** 1.5;
    const wh = smoothstep(0.55, 1, L);
    const rad = (h * Math.PI) / 180;
    const A = C * Math.cos(rad) + r.shadow[0] * ws + r.highlight[0] * wh;
    const B = C * Math.sin(rad) + r.shadow[1] * ws + r.highlight[1] * wh;

    // OKLab to sRGB.
    const l2 = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m2 = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s2 = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    d[i] = toByte(4.0767416621 * l2 - 3.3077115913 * m2 + 0.2309699292 * s2);
    d[i + 1] = toByte(-1.2684380046 * l2 + 2.6097574011 * m2 - 0.3413193965 * s2);
    d[i + 2] = toByte(-0.0041960863 * l2 - 0.7034186147 * m2 + 1.707614701 * s2);
  }
  return out;
}
