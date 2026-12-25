import { describe, expect, it } from 'vitest';
import { keptIn, roomAt } from './body-fit.mjs';

/** A round limb 4 cm across along a bone that runs 1 cm in from its front, as a shin's does, with its skin's points. */
function shin() {
  const points: number[][] = [];
  for (let y = 0; y <= 0.4; y += 0.02) {
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      points.push([0.04 * Math.cos(a), y, 0.04 * Math.sin(a) - 0.03]);
    }
  }
  return { points, length: 0.4, forward: [0, 0, 1], side: [1, 0, 0] };
}

describe('roomAt', () => {
  it('measures how near the skin is that way, not how far the limb reaches', () => {
    const body = shin();
    expect(roomAt(body, 0.2, [0, 0, 1])).toBeCloseTo(0.01, 3);
    // Within the points that lie about that way, the nearest: a little short of the skin straight back.
    const back = roomAt(body, 0.2, [0, 0, -1]);
    expect(back).toBeGreaterThan(0.06);
    expect(back).toBeLessThanOrEqual(0.07);
  });
});

describe('keptIn', () => {
  it('pulls a point that would stand out of the front in towards the bone, and leaves one with room as it was', () => {
    const body = shin();
    const pulled = keptIn(body, [0, 0.2, 0.015], 0.002, 0.85);
    expect(pulled[2]).toBeCloseTo(0.01 * 0.85 - 0.002, 3);
    expect(pulled[1]).toBe(0.2);
    expect(keptIn(body, [0, 0.2, -0.03], 0.002, 0.85)).toEqual([0, 0.2, -0.03]);
  });
});
