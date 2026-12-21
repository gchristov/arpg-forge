import { describe, expect, it } from 'vitest';
import { easeTowards } from './ease-towards';

describe('easeTowards', () => {
  it('goes all the way over its time, a frame at a time, and no further', () => {
    let share = 0;
    for (let frame = 0; frame < 3; frame++) share = easeTowards(share, 1, 0.03, 0.15);
    expect(share).toBeCloseTo(0.6, 9);
    share = easeTowards(share, 1, 0.03, 0.15);
    expect(share).toBeLessThan(1);
    for (let frame = 0; frame < 2; frame++) share = easeTowards(share, 1, 0.03, 0.15);
    expect(share).toBe(1);
  });

  it('eases back the same way', () => {
    expect(easeTowards(1, 0, 0.075, 0.15)).toBeCloseTo(0.5, 9);
    expect(easeTowards(0.2, 0, 0.075, 0.15)).toBe(0);
  });

  it('stays put once there, and a long frame, such as after the tab was in the background, lands on the target', () => {
    expect(easeTowards(1, 1, 1 / 60, 0.15)).toBe(1);
    expect(easeTowards(0, 1, 2, 0.15)).toBe(1);
  });

  it('jumps straight to the target when it takes no time', () => {
    expect(easeTowards(0.3, 1, 1 / 60, 0)).toBe(1);
  });
});
