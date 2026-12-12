// The footer penguin's choices that need no page: what it says, when it's
// annoyed, where it may be carried, how it falls and how far it walks.

export const HI = 'hi!';
export const OW = ['ow!', 'hey!!!', 'oof'] as const;
export const FLY = ['i can fly :)', 'yayyy!', 'yippee!', 'look at me :)'] as const;

/** The rig's box in px: the drawing shows at 30 px inside it. */
export const SIZE = 35.7;
/** px/s² */
export const GRAVITY = 2400;

/** Three clicks within 1.5 s, or five within 8 s. */
export function isAnnoyed(pokes: readonly number[], now: number): boolean {
  const within = (ms: number) => pokes.filter((t) => now - t <= ms).length;
  return within(1500) >= 3 || within(8000) >= 5;
}

/** Any line but the last one said. */
export function pickLine(lines: readonly string[], last: string, rand: () => number = Math.random): string {
  const pool = lines.length > 1 ? lines.filter((l) => l !== last) : lines;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

/** Positions are the box's top left in footer px; lineY is negative (above the footer). */
export interface Zone {
  width: number;
  lineY: number;
  lift: number;
}

export function clampToZone(x: number, y: number, z: Zone): { x: number; y: number } {
  return {
    x: Math.min(Math.max(x, 0), z.width - SIZE),
    y: Math.min(Math.max(y, z.lineY - z.lift), z.lineY),
  };
}

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** One step of a drop: gravity, fading sideways speed, walls, a bounce or a landing on the line. */
export function fallStep(b: Body, dt: number, z: Zone): { body: Body; landed: boolean; bounced: boolean } {
  let vx = b.vx * Math.exp(-5 * dt);
  let vy = b.vy + GRAVITY * dt;
  let x = b.x + vx * dt;
  let y = b.y + vy * dt;
  const right = z.width - SIZE;
  if (x < 0 || x > right) {
    x = Math.min(Math.max(x, 0), right);
    vx = 0;
  }
  const top = z.lineY - z.lift;
  if (y < top) {
    y = top;
    vy = 0;
  }
  let landed = false;
  let bounced = false;
  if (y >= z.lineY) {
    y = z.lineY;
    if (vy > 300) {
      vy = -vy * 0.24;
      bounced = true;
    } else {
      vy = 0;
      landed = true;
    }
  }
  return { body: { x, y, vx, vy }, landed, bounced };
}

/** The next walking leg, 160-380 px, stopping 4 px from the left or with the box 40 px from the right. */
export function nextLeg(
  x: number,
  dir: 1 | -1,
  width: number,
  rand: () => number = Math.random,
): { target: number; atEdge: boolean } {
  const left = 4;
  const right = width - 40;
  const want = x + dir * (160 + rand() * 220);
  const target = Math.min(Math.max(want, left), right);
  return { target, atEdge: target !== want };
}
