// The log page's Recent music (spec 5.3): reads /api/recent and builds the big song and the
// rows, each with a play button on the shared preview player.
import type { Recent, Track } from '../lib/api-types';
import { since, whenLine } from '../lib/recent';
import { marqueeText, measureMarquee, setMarquee } from './marquee';
import { followBars, initNote, onPreview, showNote, state, toggle } from './preview';

const SPOTIFY = 'https://open.spotify.com/';

let tracks: Track[] = [];
/** Rows whose preview link failed to load; they act like songs with no preview. */
const failed = new Set<number>();
/** Songs under the mouse; their long titles scroll. */
const hovered = new Set<HTMLElement>();

const keyOf = (i: number) => `recent:${i}`;
const hasPreview = (i: number) => !!tracks[i]?.preview && !failed.has(i);

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function spotifyLink(t: Track): HTMLAnchorElement | null {
  if (!t.url.startsWith(SPOTIFY)) return null;
  const a = make('a', 'mu-sp lt', 'Spotify ↗');
  a.setAttribute('aria-label', `${t.name} on Spotify`);
  a.href = t.url;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

function cover(t: Track, big: boolean): HTMLElement {
  if (!t.cover) {
    const none = make('span', 'cv cv-none');
    none.append((document.getElementById('mu-none') as HTMLTemplateElement).content.cloneNode(true));
    return none;
  }
  const img = document.createElement('img');
  img.src = big ? t.cover.large : t.cover.small;
  img.alt = '';
  img.width = img.height = big ? 200 : 64;
  img.loading = big ? 'eager' : 'lazy';
  img.decoding = 'async';
  if (!t.url.startsWith(SPOTIFY)) {
    const box = make('span', 'cv');
    box.append(img);
    return box;
  }
  // The Spotify link carries the name; the cover is a second way in for the pointer.
  const a = make('a', 'cv');
  a.href = t.url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.tabIndex = -1;
  a.setAttribute('aria-hidden', 'true');
  a.append(img);
  return a;
}

function button(i: number): HTMLButtonElement {
  const b = make('button', 'pl');
  b.type = 'button';
  b.dataset.track = String(i);
  b.append((document.getElementById('mu-btn') as HTMLTemplateElement).content.cloneNode(true));
  followBars(keyOf(i), b.querySelector<HTMLElement>('.pv-bars')!);
  return b;
}

/** A song's box: its title and credits scroll while the mouse is over it. */
function songBox(cls: string, i: number): HTMLElement {
  const box = make('div', cls);
  box.dataset.row = String(i);
  box.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    hovered.add(box);
    motion();
  });
  box.addEventListener('pointerleave', () => {
    hovered.delete(box);
    motion();
  });
  return box;
}

function feature(t: Track, now: number): HTMLElement {
  const row = songBox('mu-feat', 0);
  const txt = make('div', 'mu-txt');
  txt.append(
    make('span', 'mu-k', whenLine(t, now)),
    marqueeText('mu-name', t.name),
    marqueeText('mu-art', t.album ? `${t.artist} · ${t.album}` : t.artist),
  );
  const sp = spotifyLink(t);
  if (sp) txt.append(sp);
  const side = make('div', 'mu-big');
  side.append(button(0));
  row.append(cover(t, true), txt, side);
  return row;
}

function row(t: Track, i: number, now: number): HTMLElement {
  const r = songBox('mu-row', i);
  const txt = make('div', 'mu-txt');
  txt.append(marqueeText('mu-name', t.name), marqueeText('mu-art', t.artist));
  r.append(button(i), cover(t, false), txt);
  if (t.playedAt != null) r.append(make('span', 'mu-when', since(t.playedAt, now)));
  const sp = spotifyLink(t);
  if (sp) r.append(sp);
  return r;
}

function sync(): void {
  const s = state();
  document.querySelectorAll<HTMLButtonElement>('#mu .pl').forEach((b) => {
    const i = Number(b.dataset.track);
    const t = tracks[i];
    const playing = s.playing && s.key === keyOf(i);
    b.classList.toggle('playing', playing);
    b.classList.toggle('none', !hasPreview(i));
    b.setAttribute('aria-label', playing ? `Pause ${t.name}` : `Play a preview of ${t.name}`);
  });
  motion();
}

/** Long titles scroll while their song is hovered, has keyboard focus, or plays. */
function motion(): void {
  const s = state();
  document.querySelectorAll<HTMLElement>('#mu [data-row]').forEach((box) => {
    const on = hovered.has(box) || !!box.querySelector(':focus-visible') || (s.playing && s.key === keyOf(Number(box.dataset.row)));
    box.querySelectorAll<HTMLElement>('.mq').forEach((el) => setMarquee(el, on));
  });
}

function done(box: HTMLElement): void {
  box.classList.remove('loading');
  box.removeAttribute('aria-busy');
}

function empty(box: HTMLElement): void {
  const p = make('p', 'mu-empty mono', 'no recent plays');
  p.setAttribute('role', 'status');
  box.replaceChildren(p);
  done(box);
}

async function load(box: HTMLElement): Promise<void> {
  try {
    const res = await fetch('/api/recent');
    if (!res.ok) return empty(box);
    tracks = ((await res.json()) as Recent).tracks ?? [];
  } catch {
    return empty(box);
  }
  if (!tracks.length) return empty(box);
  const now = Date.now();
  const list = make('div', 'mu-list');
  tracks.slice(1).forEach((t, k) => list.append(row(t, k + 1, now)));
  box.replaceChildren(feature(tracks[0], now), list);
  done(box);
  const lines = box.querySelectorAll<HTMLElement>('.mq');
  const fit = new ResizeObserver((entries) => entries.forEach((e) => measureMarquee(e.target as HTMLElement)));
  lines.forEach((el) => fit.observe(el));
  // The text's width changes when the web fonts arrive, but not its line's.
  void document.fonts.ready.then(() => lines.forEach(measureMarquee));
  sync();
}

export function initLogMusic(): void {
  const box = document.getElementById('mu');
  if (!box) return;
  initNote();

  box.addEventListener('click', (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('.pl');
    if (!b) return;
    const i = Number(b.dataset.track);
    if (!hasPreview(i)) {
      showNote(b, event);
      return;
    }
    toggle(keyOf(i), tracks[i].preview!);
    sync();
  });

  onPreview((type, s) => {
    if (type === 'progress') return;
    if (type === 'failed' && s.key?.startsWith('recent:')) {
      const i = Number(s.key.slice(7));
      failed.add(i);
      const b = box.querySelector<HTMLElement>(`.pl[data-track="${i}"]`);
      if (b) showNote(b);
    }
    sync();
  });

  // Focus has moved by the time these run.
  box.addEventListener('focusin', () => setTimeout(motion));
  box.addEventListener('focusout', () => setTimeout(motion));
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', motion);

  void load(box);
}
