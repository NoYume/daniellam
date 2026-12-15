// The hero's music line: Daniel's current or last song, from the Worker's /api/now-playing
// (Spotify, or ListenBrainz when Spotify fails). Polls once a minute, and only while the tab is visible.
import type { NowPlaying, Track } from '../lib/api-types';
import { heroTrack } from './hero-player';

const EVERY = 60_000;

function show(el: HTMLAnchorElement, track: Track): void {
  // textContent, so a track name can never become markup.
  el.querySelector('.np-text')!.textContent = `${track.name} - ${track.artist}`;
  if (/^https:\/\//.test(track.url)) el.href = track.url;
  el.setAttribute('aria-label', `${track.nowPlaying ? 'Now playing' : 'Last played'}: ${track.name} by ${track.artist}`);
  el.removeAttribute('aria-hidden');
  el.removeAttribute('tabindex');
  el.classList.add('on');
  heroTrack(track);
}

export function initMusic(): void {
  const el = document.getElementById('np') as HTMLAnchorElement | null;
  if (!el) return;
  let timer: ReturnType<typeof setInterval> | undefined;

  // A failure or no track keeps whatever the line shows already.
  const load = async () => {
    try {
      const res = await fetch('/api/now-playing');
      if (!res.ok) return;
      const { track } = (await res.json()) as NowPlaying;
      if (track) show(el, track);
    } catch {}
  };

  const sync = () => {
    clearInterval(timer);
    timer = undefined;
    if (document.visibilityState !== 'visible') return;
    load();
    timer = setInterval(load, EVERY);
  };

  document.addEventListener('visibilitychange', sync);
  sync();
}
