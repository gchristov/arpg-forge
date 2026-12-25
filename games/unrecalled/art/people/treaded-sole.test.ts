import { describe, expect, it } from 'vitest';
import { footFrame } from './foot-frame.mjs';
import { ABOVE_FLOOR, treadedSole } from './treaded-sole.mjs';

describe('treadedSole', () => {
  it('lies wholly at or above the floor, though the toe curls far up off it', () => {
    // A foot along z, 25 cm long and 9 cm wide, its ball 15 cm from its heel, standing on a floor at 0.
    const { frame, place } = footFrame({ side: 1, axis: { at: [0, 0], along: [0, 1] }, ball: 0.15, ground: 0 });
    // Flat just above the floor, curling 3 cm up towards the tip of the toe.
    const underside = (s: number) => ABOVE_FLOOR + 6 * Math.max(0, s - 0.03) ** 2;
    const points: number[][] = [];
    for (let i = 0; i < 64; i++) {
      const angle = (i / 64) * Math.PI * 2;
      const [x, z] = [0.045 * Math.cos(angle), 0.125 + 0.125 * Math.sin(angle)];
      for (let above = 0; above <= 0.03; above += 0.002) points.push([x, underside(frame([x, 0, z]).s) + above, z]);
    }
    const sole = treadedSole({ frame, place, underside, floor: 0, points });
    expect(sole.length).toBeGreaterThan(100);
    for (const { corners } of sole) for (const [, y] of corners) expect(y).toBeGreaterThanOrEqual(0);
  });
});
