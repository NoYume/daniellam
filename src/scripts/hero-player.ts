// The hero's play button: plays the music line's song through the shared preview player.
import type { Track } from '../lib/api-types';
import { followBars, initNote, onPreview, showNote, state, toggle } from './preview';

let track: Track | null = null;
let key = '';
/** Songs whose preview link failed to load; they act like songs with no preview. */
const failed = new Set<string>();

const keyOf = (t: Track) => `${t.name}\n${t.artist}`;

function sync(): void {
  const button = document.getElementById('np-play');
  if (!button || !track) return;
  const s = state();
  const playing = s.playing && s.key === key;
  button.classList.toggle('playing', playing);
  button.classList.toggle('none', !track.preview || failed.has(key));
  button.setAttribute('aria-label', playing ? `Pause ${track.name}` : `Play a preview of ${track.name}`);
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
  if (!button) return;
  initNote();
  button.addEventListener('click', (event) => {
    if (!track) return;
    if (!track.preview || failed.has(key)) {
      showNote(button, event);
      return;
    }
    toggle(key, track.preview);
  });
  onPreview((type, s) => {
    if (type === 'failed' && s.key) {
      failed.add(s.key);
      if (s.key === key) showNote(button);
    }
    if (type !== 'progress') sync();
  });
}
