// The footer penguin comes alive once the footer is on screen: it hops from
// its spot beside the name onto the footer's top line and walks it, stopping
// now and then to wave or dance. Without JavaScript, or under reduced motion,
// it stays still in its spot. The moves are CSS keyframes in Penguin.astro;
// this file picks them and moves the penguin's box.
import rigCss from '../styles/penguin.css?inline';
import { clampToZone, fallStep, FLY, HI, isAnnoyed, nextLeg, OW, pickLine, SIZE, type Zone } from '../lib/penguin';

interface Ptr {
  cx: number; // where the pointer is now
  cy: number;
  x0: number; // where it went down
  y0: number;
  dx: number; // where it grabbed the penguin, from the box's top left
  dy: number;
  hist: { x: number; y: number; t: number }[];
}

type State = 'hop' | 'patrol' | 'busy' | 'carry' | 'fall';

const FEET = 0.94 * SIZE; // the feet's bottom, from the top of the box
const LINE_Y = -FEET + 0.5; // standing on the footer's 1 px top border
const ONCE = ['wave', 'dance', 'land', 'ouch', 'takeoff'];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// Waits for animations to end, or for their remaining time plus a little: a
// throttled page can hold back the finished promises, and the penguin
// shouldn't hang on them.
function finished(anims: Animation[]): Promise<unknown> {
  const left = Math.max(
    0,
    ...anims.map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0) - Number(a.currentTime ?? 0)),
  );
  return Promise.race([Promise.all(anims.map((a) => a.finished.catch(() => {}))), sleep(left + 250)]);
}

export function initPenguin(): void {
  const footer = document.querySelector<HTMLElement>('footer');
  const spot = footer?.querySelector<HTMLElement>('.pg-spot');
  const svg = spot?.querySelector<SVGSVGElement>('svg.pg');
  if (!footer || !spot || !svg) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  // The moves come with this script, off the page's first load.
  const style = document.createElement('style');
  style.textContent = rigCss;
  document.head.append(style);

  const actor = document.createElement('div');
  actor.className = 'pg-actor';
  actor.innerHTML = '<div class="pg-say" aria-hidden="true"></div><div class="pg-tilt"></div>';
  const tilt = actor.querySelector<HTMLElement>('.pg-tilt')!;
  const bubble = actor.querySelector<HTMLElement>('.pg-say')!;

  const s = {
    x: 0,
    y: LINE_Y,
    ang: 0,
    angV: 0,
    run: 0, // bumped to stop everything running
    leg: 0, // bumped to cut the current walking leg short
    visible: false,
    started: false,
    hopping: false,
    user: false, // someone is clicking or carrying it: patrolling waits
    userTok: 0,
    playTok: 0,
    pokes: [] as number[],
    ptr: null as null | Ptr,
    carried: false,
    falling: false,
    fallTok: 0,
    holdT: 0,
    lastFly: 0,
  };

  const active = () => s.visible && !document.hidden;

  function sync(): void {
    const state: State = s.carried ? 'carry' : s.falling ? 'fall' : s.hopping ? 'hop' : s.user ? 'busy' : 'patrol';
    if (actor.dataset.state !== state) actor.dataset.state = state;
  }

  function place(x: number, y: number): void {
    s.x = x;
    s.y = y;
    actor.style.transform = `translate(${x}px, ${y}px)`;
    tilt.style.transform = s.ang ? `rotate(${s.ang}deg)` : '';
    if (bubble.classList.contains('on')) fitBubble();
    sync();
  }

  // Speech. The bubble sits over the head and slides sideways (--dx) to stay inside the footer.
  let sayTimer = 0;
  let lastLine = '';
  function fitBubble(): void {
    const w = bubble.offsetWidth;
    const left = s.x + SIZE / 2 - w / 2;
    const room = Math.min(Math.max(left, 0), footer!.clientWidth - w) - left;
    const dx = Math.min(Math.max(room, -(w / 2 - 9)), w / 2 - 9);
    bubble.style.setProperty('--dx', `${dx}px`);
  }
  /** ms = 0 keeps the line up until the next one replaces it. */
  function say(text: string, ms: number): void {
    lastLine = text;
    bubble.textContent = text;
    bubble.classList.remove('on');
    void bubble.offsetWidth;
    fitBubble();
    bubble.classList.add('on');
    clearTimeout(sayTimer);
    if (ms) sayTimer = window.setTimeout(() => bubble.classList.remove('on'), ms);
  }
  function hush(ms: number): void {
    clearTimeout(sayTimer);
    sayTimer = window.setTimeout(() => bubble.classList.remove('on'), ms);
  }

  // Hands it back to the patrol after a quiet pause, unless someone took it again meanwhile.
  function settle(ms: number): void {
    const t = ++s.userTok;
    setTimeout(() => {
      if (s.userTok === t && !s.ptr && !s.carried && !s.falling) {
        s.user = false;
        sync();
      }
    }, ms);
  }
  const cancelWalk = () => svg!.classList.remove('walk');

  function poke(): void {
    const now = performance.now();
    s.pokes = [...s.pokes.filter((t) => now - t <= 8000), now];
    s.user = true;
    cancelWalk();
    if (isAnnoyed(s.pokes, now)) {
      say(pickLine(OW, lastLine), 1100);
      play('ouch');
      settle(1600);
    } else {
      say(HI, 1600);
      play('wave');
      settle(2500);
    }
    sync();
  }

  // Off screen or in a hidden tab, everything holds still until it's back.
  async function waitActive(run: number): Promise<void> {
    if (active()) return;
    svg!.classList.add('paused');
    while (!active() && s.run === run) await sleep(200);
    svg!.classList.remove('paused');
  }

  // One move at a time: set its class and wait for its finite animations to end.
  async function play(move: string): Promise<void> {
    const tok = ++s.playTok;
    svg!.classList.remove(...ONCE);
    void svg!.getBoundingClientRect();
    svg!.classList.add(move);
    const anims = svg!.getAnimations({ subtree: true }).filter(
      (a) => a.effect?.getComputedTiming().iterations !== Infinity,
    );
    await finished(anims);
    // A newer move may have replaced this one; its class stays.
    if (s.playTok === tok) svg!.classList.remove(move);
  }

  // Blinks run on their own, so they can happen mid-walk or mid-wave.
  async function blink(): Promise<void> {
    if (svg!.classList.contains('blink')) return;
    svg!.classList.add('blink');
    await sleep(320);
    svg!.classList.remove('blink');
  }

  // A walk told to stop finishes its current step, so the body ends upright.
  async function stopWalk(): Promise<void> {
    const anims = svg!
      .getAnimations({ subtree: true })
      .filter((a) => (a as CSSAnimation).animationName?.startsWith('pg-w-'));
    for (const a of anims) {
      const t = a.effect!.getComputedTiming();
      a.effect!.updateTiming({ iterations: Math.floor(t.currentIteration ?? 0) + 1 });
    }
    await finished(anims);
    svg!.classList.remove('walk');
  }

  async function face(left: boolean): Promise<void> {
    if (svg!.classList.contains('face-left') === left) return;
    svg!.classList.toggle('face-left', left);
    await sleep(330);
  }

  async function walkTo(x1: number, run: number): Promise<boolean> {
    await face(x1 < s.x);
    if (s.run !== run || s.user) return false;
    svg!.classList.add('walk');
    const x0 = s.x;
    const dist = Math.abs(x1 - x0);
    const dir = Math.sign(x1 - x0);
    const leg = s.leg;
    let d = 0;
    let last = performance.now();
    const cut = () => s.run !== run || s.user || s.leg !== leg;
    while (d < dist) {
      if (!active()) {
        await waitActive(run);
        last = performance.now();
        continue;
      }
      const now = await frame();
      // Checked after the frame too: a resize or a click can land while it waits.
      if (cut()) {
        svg!.classList.remove('walk');
        return false;
      }
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      // 34 px/s, easing in over the first 12 px and out over the last 12.
      const k = Math.min(1, (d + 2) / 12, (dist - d + 2) / 12);
      d = Math.min(dist, d + 34 * k * dt);
      place(x0 + dir * d, s.y);
    }
    await stopWalk();
    return true;
  }

  // Round 2's hop: a crouch, a 520 ms arc peaking 16 px above the higher end, a landing squash.
  // Resolves false if something stopped it partway (reduced motion turned on).
  async function hop(x1: number, y1: number, run: number): Promise<boolean> {
    const [x0, y0] = [s.x, s.y];
    const h = Math.min(y0, y1) - 16;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (2 * h - (y0 + y1) / 2) + t * t * y1;
      frames.push({ transform: `translate(${x0 + (x1 - x0) * t}px, ${y}px)` });
    }
    await play('takeoff');
    if (s.run !== run) return false;
    await finished([actor.animate(frames, { duration: 520, easing: 'cubic-bezier(.35,.1,.45,1)' })]);
    if (s.run !== run) return false;
    place(Math.min(x1, footer!.clientWidth - SIZE), y1);
    await play('land');
    return s.run === run;
  }

  async function blinks(run: number): Promise<void> {
    while (s.run === run) {
      await sleep(rand(2500, 6000));
      if (s.run !== run || !active() || s.carried) continue;
      await blink();
      if (Math.random() < 0.2) {
        await sleep(140);
        await blink();
      }
    }
  }

  async function patrol(run: number): Promise<void> {
    let dir: 1 | -1 = -1;
    while (s.run === run) {
      await waitActive(run);
      if (s.user) {
        await sleep(200);
        continue;
      }
      sync();
      const { target, atEdge } = nextLeg(s.x, dir, footer!.clientWidth);
      if (Math.abs(target - s.x) < 1) {
        dir = dir === 1 ? -1 : 1;
        continue;
      }
      const ok = await walkTo(target, run);
      if (s.run !== run) return;
      if (!ok) continue;
      if (atEdge) {
        dir = dir === 1 ? -1 : 1;
        await sleep(350);
        continue;
      }
      await sleep(300);
      if (s.user) continue;
      if (Math.random() < 0.55) {
        await face(false);
        if (!s.user) await play('wave');
      } else await play('dance');
      await sleep(450);
    }
  }

  async function start(): Promise<void> {
    const run = ++s.run;
    const f = footer!.getBoundingClientRect();
    const r = svg!.getBoundingClientRect();
    s.hopping = true;
    tilt.append(svg!);
    footer!.append(actor);
    place(r.left - f.left, r.top - f.top);
    if (!(await hop(s.x, LINE_Y, run))) return;
    s.hopping = false;
    sync();
    blinks(run);
    patrol(run);
  }

  const zone = (): Zone => ({ width: footer!.clientWidth, lineY: LINE_Y, lift: footer!.offsetHeight });

  // The tilt is a spring, so it swings past and settles like something hanging.
  function swing(dt: number, target: number): void {
    s.angV += ((target - s.ang) * 170 - s.angV * 11) * dt;
    s.ang += s.angV * dt;
    if (target === 0 && Math.abs(s.ang) < 0.05 && Math.abs(s.angV) < 0.05) s.ang = s.angV = 0;
  }

  // Held 200 ms, or moved 4 px: it lifts off the line and follows the pointer.
  function pickUp(): void {
    if (s.carried || !s.ptr) return;
    clearTimeout(s.holdT);
    s.carried = true;
    s.falling = false;
    ++s.fallTok;
    ++s.userTok;
    ++s.playTok;
    cancelWalk();
    svg!.classList.remove(...ONCE);
    svg!.classList.add('carry');
    actor.classList.add('held');
    s.ptr.dy += 5;
    s.lastFly = 0;
    sync();
    let last = performance.now();
    let pvx = 0;
    const step = (now: number) => {
      if (!s.carried || !s.ptr) return;
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const f = footer!.getBoundingClientRect();
      const t = clampToZone(s.ptr.cx - f.left - s.ptr.dx, s.ptr.cy - f.top - s.ptr.dy, zone());
      const k = 1 - Math.exp(-28 * dt);
      const nx = s.x + (t.x - s.x) * k;
      const ny = s.y + (t.y - s.y) * k;
      const vx = dt ? (nx - s.x) / dt : 0;
      pvx += (vx - pvx) * Math.min(1, dt * 14);
      swing(dt, Math.min(Math.max(pvx * 0.045, -26), 26));
      place(nx, ny);
      if (ny < LINE_Y - 12 && now - s.lastFly > 1900) {
        s.lastFly = now;
        say(pickLine(FLY, lastLine), 0);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Let go: it falls with part of the throw, bounces if it lands hard, and squashes on landing.
  function drop(): void {
    s.carried = false;
    actor.classList.remove('held');
    const h = s.ptr?.hist ?? [];
    const now0 = performance.now();
    const a = h.find((p) => now0 - p.t < 90) ?? h[h.length - 1];
    const b = h[h.length - 1];
    const span = a && b && b.t > a.t ? (b.t - a.t) / 1000 : 0;
    let body = {
      x: s.x,
      y: s.y,
      vx: span ? Math.min(Math.max(((b.x - a.x) / span) * 0.4, -500), 500) : 0,
      vy: span ? Math.min(Math.max(((b.y - a.y) / span) * 0.5, -700), 400) : 0,
    };
    s.falling = true;
    const tok = ++s.fallTok;
    hush(700);
    sync();
    let last = performance.now();
    const step = (now: number) => {
      if (s.fallTok !== tok) return;
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000));
      last = now;
      const r = fallStep(body, dt, zone());
      body = r.body;
      swing(dt, 0);
      if (r.landed) {
        s.falling = false;
        svg!.classList.remove('carry');
        s.ang = s.angV = 0;
        place(body.x, LINE_Y);
        play('land');
        settle(900);
        return;
      }
      place(body.x, body.y);
      if (r.bounced) play('land');
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Pointer: a press and release that doesn't become a drag is a click.
  actor.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    actor.setPointerCapture(e.pointerId);
    const f = footer.getBoundingClientRect();
    s.ptr = {
      cx: e.clientX,
      cy: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      dx: e.clientX - f.left - s.x,
      dy: e.clientY - f.top - s.y,
      hist: [{ x: e.clientX, y: e.clientY, t: performance.now() }],
    };
    s.user = true;
    ++s.userTok;
    sync();
    if (s.falling) pickUp(); // caught on the way down
    else s.holdT = window.setTimeout(pickUp, 200);
  });
  actor.addEventListener('pointermove', (e) => {
    const p = s.ptr;
    if (!p) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) return release(false);
    p.cx = e.clientX;
    p.cy = e.clientY;
    p.hist.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (p.hist.length > 12) p.hist.shift();
    if (!s.carried && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 4) pickUp();
  });
  // A cancelled pointer (the browser took the touch, say) drops it like a release.
  const release = (click: boolean) => {
    if (!s.ptr) return;
    clearTimeout(s.holdT);
    if (s.carried) drop();
    else if (click) poke();
    else settle(400);
    s.ptr = null;
  };
  actor.addEventListener('pointerup', () => release(true));
  // Any other way the press can end without a pointerup drops it too.
  actor.addEventListener('pointercancel', () => release(false));
  actor.addEventListener('lostpointercapture', () => release(false));
  actor.addEventListener('contextmenu', () => release(false));
  addEventListener('blur', () => release(false));

  // Back to the spot, still: for reduced motion turned on mid-visit.
  function home(): void {
    s.run++;
    s.started = false;
    s.hopping = false;
    s.user = false;
    s.ang = s.angV = 0;
    s.ptr = null;
    s.carried = s.falling = false;
    ++s.fallTok;
    clearTimeout(s.holdT);
    actor.classList.remove('held');
    bubble.classList.remove('on');
    actor.getAnimations().forEach((a) => a.cancel());
    svg!.classList.remove('walk', 'blink', 'paused', 'face-left', 'carry', ...ONCE);
    spot!.append(svg!);
    actor.remove();
  }

  new IntersectionObserver(
    ([e]) => {
      s.visible = e.isIntersecting;
      if (e.intersectionRatio >= 0.6 && !s.started && !motion.matches) {
        s.started = true;
        start();
      }
    },
    { threshold: [0, 0.6] },
  ).observe(footer);

  motion.addEventListener('change', () => {
    if (motion.matches) home();
    else if (s.visible && !s.started) {
      s.started = true;
      start();
    }
  });

  // A narrower window: back within the line, and a fresh leg from there. A
  // phone toolbar showing or hiding changes only the height, so it's ignored.
  let width = footer.clientWidth;
  addEventListener('resize', () => {
    if (!actor.isConnected || footer.clientWidth === width) return;
    width = footer.clientWidth;
    s.leg++;
    const right = footer.clientWidth - SIZE;
    if (s.x > right) place(Math.max(0, right), s.y);
  });
}
