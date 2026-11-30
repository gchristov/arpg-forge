import { describe, expect, it } from 'vitest';
import { flickerOf } from './glow-flicker';

describe('flickerOf', () => {
  const waves = [{ rate: 9, depth: 0.06, phase: 1 }, { rate: 23, depth: 0.04, phase: 3 }];

  it('keeps a steady light steady', () => {
    expect(flickerOf({ flicker: 0, seed: 4 }, 1.3, waves)).toBe(1);
  });

  it("wavers by the look's waves, as deep as the light flickers", () => {
    const seconds = 0.7;
    const light = { flicker: 0.5, seed: 2 };
    const expected = 1 + Math.sin(seconds * 9 + 2) * 0.06 * 0.5 + Math.sin(seconds * 23 + 6) * 0.04 * 0.5;
    expect(flickerOf(light, seconds, waves)).toBe(expected);
    expect(flickerOf(light, seconds, [])).toBe(1);
  });
});
