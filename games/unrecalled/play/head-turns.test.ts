import { describe, expect, it } from 'vitest';
import { headAngle, HeadTurns } from './head-turns';

describe('headAngle', () => {
  it('is how far round from its facing a head must turn to look at U-7, above 0 towards its left', () => {
    // Facing east (1, 0), its left is (0, -1).
    expect(headAngle(1, 0, 5, 0)).toBeCloseTo(0);
    expect(headAngle(1, 0, 0, -3)).toBeCloseTo(Math.PI / 2);
    expect(headAngle(1, 0, 0, 3)).toBeCloseTo(-Math.PI / 2);
  });

  it('reaches right round behind the body, wrapping at half a turn', () => {
    expect(Math.abs(headAngle(1, 0, -4, 0))).toBeCloseTo(Math.PI);
    expect(headAngle(1, 0, -4, -0.01)).toBeGreaterThan(3.1);
    expect(headAngle(1, 0, -4, 0.01)).toBeLessThan(-3.1);
    // However the body faces.
    expect(headAngle(0, 1, 0, -2)).toBeCloseTo(Math.PI);
    expect(headAngle(-Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2)).toBeCloseTo(Math.PI);
  });
});

describe('HeadTurns', () => {
  const look = { bone: 'Turret', speed: 4 };

  it('comes round no faster than its speed, until it looks where it wants', () => {
    const heads = new HeadTurns();
    expect(heads.turn(1, look, 1, 0.1).Turret).toBeCloseTo(0.4);
    expect(heads.turn(1, look, 1, 0.1).Turret).toBeCloseTo(0.8);
    expect(heads.turn(1, look, 1, 0.1).Turret).toBeCloseTo(1);
    expect(heads.turn(1, look, 1, 0.1).Turret).toBeCloseTo(1);
  });

  it('goes the shorter way round, across behind the body', () => {
    const heads = new HeadTurns();
    for (let i = 0; i < 100; i++) heads.turn(1, look, 3, 1 / 60);
    // From 3 radians to -3 is 0.28 the short way, on through half a turn, not 6 back past the front.
    expect(heads.turn(1, look, -3, 0.05).Turret).toBeCloseTo(3.2 - 2 * Math.PI);
    for (let i = 0; i < 10; i++) heads.turn(1, look, -3, 1 / 60);
    expect(heads.turn(1, look, -3, 1 / 60).Turret).toBeCloseTo(-3);
  });

  it('holds where it is with nothing to look at, and keeps each actor apart until forgotten', () => {
    const heads = new HeadTurns();
    heads.turn(1, look, 1, 1);
    expect(heads.turn(1, look, null, 1).Turret).toBeCloseTo(1);
    expect(heads.turn(2, look, null, 1).Turret).toBe(0);
    heads.keepOnly((id) => id === 2);
    expect(heads.turn(1, look, null, 1).Turret).toBe(0);
  });
});
