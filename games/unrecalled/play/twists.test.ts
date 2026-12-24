import { describe, expect, it } from 'vitest';
import { Twists } from './twists';

/** The angle an actor drawn facing (`x`, `y`) on the ground is turned round, as the renderer turns it. */
const turnOf = (facing: { x: number; y: number }) => Math.atan2(facing.x, facing.y);

describe('a twist', () => {
  it('turns the way an actor is drawn facing by its angle at once, above 0 towards its left', () => {
    const twists = new Twists();
    twists.twist(3, 0.4, 0.2);
    const facing = { ...twists.turned(3, 0, 1) };
    expect(turnOf(facing)).toBeCloseTo(0.4, 9);
    expect(Math.hypot(facing.x, facing.y)).toBeCloseTo(1, 9);
    // Facing (0, 1), its left is (1, 0).
    expect(facing.x).toBeGreaterThan(0);
  });

  it('eases back to the way it faces, and is gone once its time is over', () => {
    const twists = new Twists();
    twists.twist(3, -0.5, 0.2);
    twists.advance(0.1);
    expect(twists.of(3)).toBeCloseTo(-0.5 / 4, 9);
    twists.advance(0.11);
    expect(twists.of(3)).toBe(0);
    expect(twists.turned(3, 0.6, -0.8)).toEqual({ x: 0.6, y: -0.8 });
  });

  it('leaves other actors as they face, and a new twist takes over', () => {
    const twists = new Twists();
    twists.twist(3, 0.5, 0.2);
    expect(twists.of(4)).toBe(0);
    twists.twist(3, -0.2, 0.3);
    expect(twists.of(3)).toBeCloseTo(-0.2, 9);
  });
});
