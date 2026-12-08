// The hero after the first paint: its credit and haze, and the depth
// parallax on scroll (spec 7.5).
import type { HeroPhoto } from '../lib/hero-data';

declare global {
  interface Window {
    /** Set by the head script in Base.astro: every photo, and the one it picked. */
    __hero?: { photos: HeroPhoto[]; pick: HeroPhoto };
  }
}

export function initHero(): void {
  const hero = document.querySelector<HTMLElement>('.hero');
  const data = window.__hero;
  if (!hero || !data) return;
  const media = hero.querySelector<HTMLElement>('.hero-media')!;
  const haze = hero.querySelector<HTMLElement>('.haze')!;
  const content = hero.querySelector<HTMLElement>('.hero-content')!;

  const describe = (photo: HeroPhoto) => {
    const credit = document.getElementById('credit');
    if (credit) credit.textContent = photo.credit;
    const footCredit = document.getElementById('footCredit');
    if (footCredit) footCredit.textContent = photo.footCredit;
    hero.dataset.haze = photo.haze;
    document.documentElement.dataset.hero = photo.id;
  };
  describe(data.pick);

  // Depth parallax: the photo moves at .55× the scroll, the haze at .3× and
  // the title at .18× while it fades. Reduced motion keeps everything still.
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let queued = false;
  const apply = () => {
    queued = false;
    if (reduce.matches) {
      media.style.transform = haze.style.transform = content.style.transform = content.style.opacity = '';
      return;
    }
    const height = hero.offsetHeight;
    const s = Math.min(height, Math.max(0, window.scrollY));
    const p = s / height;
    media.style.transform = `translate3d(0, ${(s * 0.55).toFixed(1)}px, 0) scale(${(1 + p * 0.08).toFixed(4)})`;
    haze.style.transform = `translate3d(0, ${(s * 0.3).toFixed(1)}px, 0)`;
    content.style.transform = `translate3d(0, ${(s * 0.18).toFixed(1)}px, 0)`;
    content.style.opacity = Math.max(0, 1 - p * 1.6).toFixed(3);
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(apply);
  };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  // A reload or Back can restore a mid-page scroll after this runs.
  addEventListener('load', apply);
  addEventListener('pageshow', apply);
  reduce.addEventListener('change', apply);
  apply();
}
