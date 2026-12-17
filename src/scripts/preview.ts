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

export interface PreviewState {
  /** The song loaded, or null when stopped. */
  key: string | null;
  playing: boolean;
  /** How far through the clip, 0 to 1. */
  progress: number;
}

type PreviewEvent = 'change' | 'progress' | 'failed';

let audio: HTMLAudioElement | null = null;
let key: string | null = null;
let actx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let freq: Uint8Array<ArrayBuffer> | null = null;
let levels = newLevels();
let raf = 0;
let failedLoad = false;
const listeners: ((type: PreviewEvent, s: PreviewState) => void)[] = [];
const bars = new Map<string, HTMLElement>();

export function state(): PreviewState {
  const a = audio;
  const playing = !!a && !!key && !a.paused;
  const progress = a && a.duration ? Math.min(1, a.currentTime / a.duration) : 0;
  return { key, playing, progress };
}

export function onPreview(fn: (type: PreviewEvent, s: PreviewState) => void): void {
  listeners.push(fn);
}

function emit(type: PreviewEvent): void {
  const s = state();
  for (const fn of listeners) fn(type, s);
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function el(): HTMLAudioElement {
  if (audio) return audio;
  const a = new Audio();
  // Apple's preview files send CORS headers, so Web Audio can read the music for the bars.
  a.crossOrigin = 'anonymous';
  a.preload = 'none';
  a.addEventListener('play', () => emit('change'));
  a.addEventListener('playing', () => {
    if (!raf) raf = requestAnimationFrame(frame);
  });
  a.addEventListener('pause', () => {
    rest();
    emit('change');
  });
  a.addEventListener('ended', () => {
    rest();
    emit('change');
  });
  a.addEventListener('timeupdate', () => emit('progress'));
  a.addEventListener('error', () => {
    if (key && a.getAttribute('src')) fail();
  });
  addEventListener('pagehide', stop);
  audio = a;
  return a;
}

// Built inside the first click, since Safari starts audio only there. If Web Audio
// fails, the music still plays and the bars keep their CSS bounce.
function graph(a: HTMLAudioElement): void {
  if (actx) {
    actx.resume().catch(() => {});
    return;
  }
  // Safari counts Web Audio as ambient sound, which the phone's silent switch mutes;
  // a playback session plays like a music app instead.
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'playback';
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    actx = new Ctx();
    const src = actx.createMediaElementSource(a);
    analyser = actx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.35;
    src.connect(analyser);
    analyser.connect(actx.destination);
    freq = new Uint8Array(analyser.frequencyBinCount);
  } catch {
    analyser = null;
  }
}

function frame(): void {
  raf = 0;
  const group = key ? bars.get(key) : undefined;
  if (!audio || audio.paused || !analyser || !actx || !freq || !group || still()) return;
  analyser.getByteFrequencyData(freq);
  const scales = bandScales(freq, actx.sampleRate / analyser.fftSize, levels);
  group.classList.add('live');
  group.querySelectorAll<HTMLElement>('i').forEach((b, k) => {
    b.style.transform = `scaleY(${scales[k].toFixed(3)})`;
  });
  raf = requestAnimationFrame(frame);
}

/** Hands the bars back to their CSS bounce. */
function rest(): void {
  cancelAnimationFrame(raf);
  raf = 0;
  levels = newLevels();
  for (const group of bars.values()) {
    group.classList.remove('live');
    group.querySelectorAll<HTMLElement>('i').forEach((b) => (b.style.transform = ''));
  }
}

function fail(): void {
  if (failedLoad) return;
  failedLoad = true;
  const a = audio!;
  a.pause();
  a.removeAttribute('src');
  a.load();
  rest();
  emit('failed');
  key = null;
  emit('change');
}

/** Plays or pauses a song's preview. Call it inside the click. */
export function toggle(song: string, url: string): void {
  const a = el();
  graph(a);
  if (song === key) {
    if (a.paused) a.play().catch(onPlayError);
    else a.pause();
    return;
  }
  if (key) stop();
  key = song;
  failedLoad = false;
  a.src = url;
  a.play().catch(onPlayError);
}

function onPlayError(err: unknown): void {
  if ((err as DOMException)?.name !== 'AbortError') fail();
}

/** Stops the music and forgets the song. */
export function stop(): void {
  if (!audio || !key) return;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  key = null;
  rest();
  emit('change');
}

/** The bar group that follows a song while it plays (one group per song). */
export function followBars(song: string, group: HTMLElement): void {
  bars.set(song, group);
}

let note: HTMLElement | null = null;
let noteTimer: ReturnType<typeof setTimeout> | undefined;

/** Adds the note's live region to the page, empty, so screen readers know it before it speaks. */
export function initNote(): void {
  if (note) return;
  note = document.createElement('div');
  note.className = 'pv-note';
  note.setAttribute('role', 'status');
  document.body.append(note);
}

/** "no preview for this song", at the cursor, or beside the button from the keyboard. */
export function showNote(button: HTMLElement, event?: MouseEvent): void {
  initNote();
  const n = note!;
  const r = button.getBoundingClientRect();
  const byPointer = !!event && event.detail > 0;
  const x = byPointer ? event!.clientX : r.right;
  n.textContent = 'no preview for this song';
  // Beside the point, and moved left as far as it takes to stay on screen: the hero's
  // button sits at the right edge.
  n.style.left = `${Math.max(8, Math.min(x + 12, innerWidth - n.offsetWidth - 8))}px`;
  n.style.top = `${byPointer ? event!.clientY : r.top + r.height / 2}px`;
  n.classList.add('on');
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    n.classList.remove('on');
    // Empty again, so the next press is a fresh announcement.
    n.textContent = '';
  }, 1600);
}
