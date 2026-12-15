// The hero's play button and the docked player: plays the music line's song through the
// shared preview player, and keeps a small card in the corner once the line scrolls away.
import type { Track } from '../lib/api-types';
import { followBars, initNote, onPreview, showNote, state, stop, toggle } from './preview';

const PROFILE = 'https://listenbrainz.org/user/NoYume/';

let track: Track | null = null;
let key = '';
/** The song the card shows: the last one pressed. */
let docked: Track | null = null;
let dockedKey = '';
/** Play was pressed since the last × or failure. */
let pressed = false;
let lineOnScreen = true;
/** Songs whose preview link failed to load; they act like songs with no preview. */
const failed = new Set<string>();

const keyOf = (t: Track) => `${t.name}\n${t.artist}`;
const link = (t: Track) => (/^https:\/\//.test(t.url) ? t.url : PROFILE);

function label(button: HTMLElement, t: Track, playing: boolean): void {
  button.classList.toggle('playing', playing);
  button.setAttribute('aria-label', playing ? `Pause ${t.name}` : `Play a preview of ${t.name}`);
}

function sync(): void {
  const s = state();
  const button = document.getElementById('np-play');
  if (button && track) {
    label(button, track, s.playing && s.key === key);
    button.classList.toggle('none', !track.preview || failed.has(key));
  }
  const dock = document.getElementById('dock');
  const dockPlay = document.getElementById('dock-play');
  if (dock && dockPlay && docked) label(dockPlay, docked, s.playing && s.key === dockedKey);
  dock?.classList.toggle('on', pressed && !lineOnScreen);
}

/** Puts the card's progress line back to the start. */
function resetProgress(): void {
  const bar = document.querySelector<HTMLElement>('#dock .dock-bar');
  if (bar) bar.style.transform = 'scaleX(0)';
}

function fillDock(t: Track): void {
  const dock = document.getElementById('dock');
  if (!dock) return;
  resetProgress();
  const href = link(t);
  const cover = dock.querySelector<HTMLAnchorElement>('.dock-cover')!;
  cover.hidden = !t.cover;
  if (t.cover) {
    cover.href = href;
    cover.querySelector('img')!.src = t.cover.small;
  }
  const title = dock.querySelector<HTMLAnchorElement>('.dock-title')!;
  title.textContent = t.name;
  title.href = href;
  dock.querySelector('.dock-artist')!.textContent = t.artist;
}

function play(t: Track, k: string): void {
  if (k !== dockedKey) {
    docked = t;
    dockedKey = k;
    fillDock(t);
  }
  pressed = true;
  toggle(k, t.preview!);
  sync();
}

/** Called with every track the music line shows. */
export function heroTrack(next: Track): void {
  const nextKey = keyOf(next);
  if (track && nextKey === key && next.preview === track.preview) return;
  track = next;
  key = nextKey;
  const group = document.querySelector<HTMLElement>('#np .np-bars');
  if (group) followBars(key, group);
  sync();
}

export function initHeroPlayer(): void {
  const button = document.getElementById('np-play');
  const line = document.getElementById('np');
  if (!button || !line) return;
  initNote();

  button.addEventListener('click', (event) => {
    if (!track) return;
    if (!track.preview || failed.has(key)) {
      showNote(button, event);
      return;
    }
    play(track, key);
  });
  document.getElementById('dock-play')?.addEventListener('click', () => {
    if (docked?.preview) play(docked, dockedKey);
  });
  document.getElementById('dock-close')?.addEventListener('click', () => {
    pressed = false;
    stop();
    resetProgress();
    sync();
    // Back to the hero button without scrolling the visitor away from where they were.
    button.focus({ preventScroll: true });
  });

  new IntersectionObserver(([entry]) => {
    lineOnScreen = entry.isIntersecting;
    sync();
  }).observe(line);

  onPreview((type, s) => {
    if (type === 'progress') {
      const bar = document.querySelector<HTMLElement>('#dock .dock-bar');
      if (bar && s.key === dockedKey) bar.style.transform = `scaleX(${s.progress.toFixed(4)})`;
      return;
    }
    if (type === 'failed' && s.key) {
      failed.add(s.key);
      if (s.key === dockedKey) pressed = false;
      if (s.key === key) showNote(button);
    }
    sync();
  });
}
