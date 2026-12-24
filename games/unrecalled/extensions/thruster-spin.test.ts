import { describe, expect, it } from 'vitest';
import { easedSpin, exhaustAfter, type ThrusterMotion } from './thruster-spin';

const MOTION: ThrusterMotion = { idleSpin: 0.5, dashSpin: 10, spinEase: 8, exhaustSeconds: 0.25 };

/** Runs `step` for `seconds` in frames of `frame` seconds, from `start`. */
const over = (start: number, seconds: number, frame: number, step: (value: number, frameSeconds: number) => number): number => {
  let value = start;
  for (let t = 0; t < seconds - 1e-9; t += frame) value = step(value, frame);
  return value;
};

describe('thruster spin', () => {
  it('stays at the idle spin while U-7 is not dashing', () => {
    expect(easedSpin(MOTION.idleSpin, false, 1 / 60, MOTION)).toBeCloseTo(MOTION.idleSpin);
  });

  it('eases up towards the dash spin while dashing, never past it, and back down after', () => {
    const quarter = easedSpin(MOTION.idleSpin, true, 0.05, MOTION);
    expect(quarter).toBeGreaterThan(MOTION.idleSpin);
    expect(quarter).toBeLessThan(MOTION.dashSpin);
    const dashed = over(MOTION.idleSpin, 1, 1 / 60, (s, dt) => easedSpin(s, true, dt, MOTION));
    expect(dashed).toBeCloseTo(MOTION.dashSpin, 2);
    const settled = over(dashed, 1, 1 / 60, (s, dt) => easedSpin(s, false, dt, MOTION));
    expect(settled).toBeCloseTo(MOTION.idleSpin, 2);
  });

  it('eases the same over a second whatever the frame rate', () => {
    const fast = over(MOTION.idleSpin, 0.2, 1 / 120, (s, dt) => easedSpin(s, true, dt, MOTION));
    const slow = over(MOTION.idleSpin, 0.2, 1 / 20, (s, dt) => easedSpin(s, true, dt, MOTION));
    expect(fast).toBeCloseTo(slow, 6);
  });
});

describe('thruster exhaust', () => {
  it('burns only from a dash: none without one', () => {
    expect(over(0, 2, 1 / 60, (e, dt) => exhaustAfter(e, false, dt, MOTION))).toBe(0);
  });

  it('burns at full while dashing, then dies away over its seconds', () => {
    expect(exhaustAfter(0, true, 1 / 60, MOTION)).toBe(1);
    const half = exhaustAfter(1, false, MOTION.exhaustSeconds / 2, MOTION);
    expect(half).toBeCloseTo(0.5);
    expect(exhaustAfter(half, false, MOTION.exhaustSeconds, MOTION)).toBe(0);
  });
});
