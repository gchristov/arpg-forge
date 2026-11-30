import { describe, expect, it } from 'vitest';
import { viewerLightOf, LANTERN } from './viewer-light';
import type { Mood } from './look';

describe('viewerLightOf', () => {
  const mood: Mood = { background: 0, ambient: 0, ambientIntensity: 0, viewerLightRadius: 5 };

  it('carries a warm lantern at head height when the mood names no light of its own', () => {
    expect(viewerLightOf(mood)).toEqual({ ...LANTERN, distance: 8 });
  });

  it("carries the mood's own light, such as one glowing from a machine's chest", () => {
    const glow = { colour: 0x3ac8ff, height: 0.8, intensity: 2 };
    expect(viewerLightOf({ ...mood, viewerLight: glow, viewerLightRadius: 2 })).toEqual({ ...glow, distance: 3.2 });
  });
});
