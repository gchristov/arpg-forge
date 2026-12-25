import { describe, expect, it } from 'vitest';
import { pistonArms } from './model-machinery.mjs';

describe('pistonArms', () => {
  it('runs an arm from each end of a mounted piston to the bone\'s line, at that end\'s height', () => {
    const [start, end] = [[0.02, 0.1, 0.03], [0.015, 0.3, 0.025]];
    expect(pistonArms(start!, end!)).toEqual([[start, [0, 0.1, 0]], [end, [0, 0.3, 0]]]);
  });
});
