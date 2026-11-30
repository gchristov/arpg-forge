import { describe, expect, it } from 'vitest';
import { viewerLightOf } from './viewer-light';
import type { Mood } from './look';

describe('viewerLightOf', () => {
  const lantern = { colour: 0xfff1dd, height: 1.2, intensity: 1.4, reach: 1.6 };
  const mood: Mood = { background: 0, ambient: 0, ambientIntensity: 0, viewerLightRadius: 5, viewerLight: lantern };

  it("carries the mood's light, reaching as many times its radius as the mood says", () => {
    expect(viewerLightOf(mood)).toEqual({ colour: 0xfff1dd, height: 1.2, intensity: 1.4, distance: 8 });
    expect(viewerLightOf({ ...mood, viewerLight: { ...lantern, reach: 2 } }).distance).toBe(10);
  });

  it("carries the mood's own light, such as one glowing from a machine's chest", () => {
    const glow = { colour: 0x3ac8ff, height: 0.8, intensity: 2, reach: 1.6 };
    expect(viewerLightOf({ ...mood, viewerLight: glow, viewerLightRadius: 2 })).toEqual({ colour: 0x3ac8ff, height: 0.8, intensity: 2, distance: 3.2 });
  });
});
