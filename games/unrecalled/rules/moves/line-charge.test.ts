import { describe, expect, it } from 'vitest';
import { chargePace } from './line-charge';

describe('chargePace', () => {
  it('goes flat out until its skid, then slows with what is left, never below a quarter', () => {
    expect(chargePace(3, 1.5)).toBe(1);
    expect(chargePace(1.5, 1.5)).toBe(1);
    expect(chargePace(0.75, 1.5)).toBeCloseTo(0.5);
    expect(chargePace(0.1, 1.5)).toBe(0.25);
  });

  it('never slows without a skid', () => {
    expect(chargePace(0.1, 0)).toBe(1);
  });
});
