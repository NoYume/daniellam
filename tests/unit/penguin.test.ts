import { describe, expect, test } from 'bun:test';
import { clampToZone, fallStep, FLY, GRAVITY, HI, isAnnoyed, nextLeg, OW, pickLine, SIZE } from '../../src/lib/penguin';

const z = { width: 600, lineY: -33, lift: 110 };
const now = 100_000;

describe('lines', () => {
  test('are the spec lines, lowercase', () => {
    expect(HI).toBe('hi!');
    expect(OW).toEqual(['ow!', 'hey!!!', 'oof']);
    expect(FLY).toEqual(['i can fly :)', 'yayyy!', 'yippee!', 'look at me :)']);
  });
  test('pickLine never repeats the last line', () => {
    for (const r of [0, 0.34, 0.67, 0.99]) expect(pickLine(OW, 'ow!', () => r)).not.toBe('ow!');
  });
  test('pickLine reaches every other line', () => {
    const seen = new Set([0, 0.5, 0.99].map((r) => pickLine(FLY, 'yayyy!', () => r)));
    expect(seen).toEqual(new Set(['i can fly :)', 'yippee!', 'look at me :)']));
  });
  test('pickLine with one line returns it', () => expect(pickLine(['hi!'], 'hi!', () => 0)).toBe('hi!'));
});

describe('isAnnoyed', () => {
  test('one click is friendly', () => expect(isAnnoyed([now], now)).toBe(false));
  test('three clicks within 1.5 s', () => expect(isAnnoyed([now - 1400, now - 700, now], now)).toBe(true));
  test('three clicks over 1.6 s are not', () => expect(isAnnoyed([now - 1600, now - 800, now], now)).toBe(false));
  test('five clicks within 8 s', () =>
    expect(isAnnoyed([now - 7900, now - 6000, now - 4000, now - 2000, now], now)).toBe(true));
  test('four within 8 s are not', () => expect(isAnnoyed([now - 6000, now - 4000, now - 2000, now], now)).toBe(false));
  test('clicks older than 8 s do not count', () =>
    expect(isAnnoyed([now - 9000, now - 8500, now - 8100, now - 2000, now], now)).toBe(false));
});

describe('clampToZone', () => {
  test('keeps the box on the footer and between the line and the lift', () => {
    expect(clampToZone(-10, 0, z)).toEqual({ x: 0, y: -33 });
    expect(clampToZone(999, -999, z)).toEqual({ x: 600 - SIZE, y: -143 });
    expect(clampToZone(100, -60, z)).toEqual({ x: 100, y: -60 });
  });
});

describe('fallStep', () => {
  test('gravity pulls down', () => {
    const { body, landed } = fallStep({ x: 100, y: -120, vx: 0, vy: 0 }, 0.01, z);
    expect(body.vy).toBeCloseTo(GRAVITY * 0.01);
    expect(landed).toBe(false);
  });
  test('a fast landing bounces with 24% of the speed', () => {
    const r = fallStep({ x: 100, y: -34, vx: 0, vy: 500 }, 0.01, z);
    expect(r.bounced).toBe(true);
    expect(r.landed).toBe(false);
    expect(r.body.y).toBe(-33);
    expect(r.body.vy).toBeCloseTo(-(500 + GRAVITY * 0.01) * 0.24);
  });
  test('a slow landing settles on the line', () => {
    const r = fallStep({ x: 100, y: -34, vx: 0, vy: 200 }, 0.01, z);
    expect(r.landed).toBe(true);
    expect(r.body).toMatchObject({ y: -33, vy: 0 });
  });
  test('a throw stops at the top of the area and at the sides', () => {
    expect(fallStep({ x: 100, y: -142, vx: 0, vy: -900 }, 0.01, z).body).toMatchObject({ y: -143, vy: 0 });
    const side = fallStep({ x: 590, y: -80, vx: 500, vy: 0 }, 0.05, z).body;
    expect(side.x).toBe(600 - SIZE);
    expect(side.vx).toBe(0);
  });
  test('sideways speed fades', () => {
    expect(fallStep({ x: 100, y: -120, vx: 100, vy: 0 }, 0.1, z).body.vx).toBeCloseTo(100 * Math.exp(-0.5));
  });
});

describe('nextLeg', () => {
  test('legs run 160-380 px', () => {
    expect(nextLeg(300, -1, 1000, () => 0)).toEqual({ target: 140, atEdge: false });
    expect(nextLeg(300, 1, 1000, () => 1)).toEqual({ target: 680, atEdge: false });
  });
  test('a leg stops at the edges: 4 px from the left, the box 40 px from the right', () => {
    expect(nextLeg(100, -1, 1000, () => 0)).toEqual({ target: 4, atEdge: true });
    expect(nextLeg(900, 1, 1000, () => 0)).toEqual({ target: 960, atEdge: true });
  });
  test('past an edge, it heads back to it', () => {
    expect(nextLeg(990, 1, 300, () => 0)).toEqual({ target: 260, atEdge: true });
  });
});
