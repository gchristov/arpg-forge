import { describe, expect, it } from 'vitest';
import { Footfalls, stepShake } from './heavy-steps';

/** The feet's heights through a walk cycle as a walk clip moves them: the right foot swinging, then the left. */
const CYCLE: Array<[number, number]> = [
  [0.04, 0.04], [0.04, 0.09], [0.04, 0.16], [0.04, 0.12], [0.04, 0.06], [0.04, 0.045],
  [0.05, 0.04], [0.1, 0.04], [0.17, 0.04], [0.11, 0.04], [0.05, 0.04], [0.04, 0.04],
];

describe('footfalls', () => {
  it('finds each foot coming down once a step, the right then the left', () => {
    const footfalls = new Footfalls(0.06, 0.015);
    const down: Array<0 | 1> = [];
    for (let lap = 0; lap < 2; lap++) {
      for (const [left, right] of CYCLE) {
        const foot = footfalls.track(7, left, right);
        if (foot !== null) down.push(foot);
      }
    }
    expect(down).toEqual([1, 0, 1, 0]);
  });

  it('finds none while both feet stay down, or a foot only shuffles', () => {
    const footfalls = new Footfalls(0.06, 0.015);
    for (const [left, right] of [[0.04, 0.04], [0.04, 0.07], [0.04, 0.04], [0.08, 0.04], [0.04, 0.04]] as const) {
      expect(footfalls.track(1, left, right)).toBeNull();
    }
  });

  it('keeps each walker\'s feet apart', () => {
    const footfalls = new Footfalls(0.06, 0.015);
    footfalls.track(1, 0.04, 0.15);
    expect(footfalls.track(2, 0.04, 0.04)).toBeNull();
    expect(footfalls.track(1, 0.04, 0.04)).toBe(1);
  });
});

describe('a step\'s shake', () => {
  it('is strongest right by U-7, easing off to nothing at its reach and beyond', () => {
    expect(stepShake(0.14, 8, 0)).toBeCloseTo(0.14);
    expect(stepShake(0.14, 8, 2)).toBeGreaterThan(stepShake(0.14, 8, 5));
    expect(stepShake(0.14, 8, 5)).toBeGreaterThan(0);
    expect(stepShake(0.14, 8, 8)).toBe(0);
    expect(stepShake(0.14, 8, 12)).toBe(0);
  });
});
