// A line of text too long for its space: cut with an ellipsis at rest, and scrolled to show the
// rest only when the caller asks (hover, keyboard focus, playing). It scrolls out at an even
// speed, pauses, comes back twice as fast and pauses again. It never moves under reduced motion.

const SPEED = 45; // px a second, out
const HOLD = 1500; // ms paused at each end

const anims = new WeakMap<HTMLElement, Animation>();
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A `<span class="<cls> mq">` around the text, ready to scroll. */
export function marqueeText(cls: string, text: string): HTMLElement {
  const el = document.createElement('span');
  el.className = `${cls} mq`;
  const inner = document.createElement('span');
  inner.className = 'mq-in';
  inner.textContent = text;
  el.append(inner);
  return el;
}

/** How far the text runs past its line, in px; 0 when it fits. */
function hidden(el: HTMLElement): number {
  const over = el.firstElementChild!.getBoundingClientRect().width - el.clientWidth;
  return over > 1 ? Math.ceil(over) : 0;
}

/** Scrolls the text while `on`, if it is cut; stops and puts it back otherwise. */
export function setMarquee(el: HTMLElement, on: boolean): void {
  const running = anims.get(el);
  const d = on && !still() ? hidden(el) : 0;
  if (d && running) return;
  if (!d) {
    running?.cancel();
    anims.delete(el);
    el.classList.remove('run');
    return;
  }
  el.classList.add('run');
  const out = (d / SPEED) * 1000;
  const total = HOLD + out + HOLD + out / 2;
  const at = (ms: number) => ms / total;
  const end = `translateX(${-d}px)`;
  const inner = el.firstElementChild as HTMLElement;
  anims.set(
    el,
    inner.animate(
      [
        { transform: 'translateX(0)', offset: 0 },
        { transform: 'translateX(0)', offset: at(HOLD), easing: 'ease-in-out' },
        { transform: end, offset: at(HOLD + out) },
        { transform: end, offset: at(2 * HOLD + out), easing: 'ease-in-out' },
        { transform: 'translateX(0)', offset: 1 },
      ],
      { duration: total, iterations: Infinity },
    ),
  );
}

/** Rechecks the fit after a resize or a font load. A cut line gets its full text as a tooltip. */
export function measureMarquee(el: HTMLElement): void {
  if (hidden(el)) el.title = el.textContent ?? '';
  else el.removeAttribute('title');
  if (anims.has(el)) {
    // Start again with the new distance.
    setMarquee(el, false);
    setMarquee(el, true);
  }
}
