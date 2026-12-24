import { describe, expect, it } from 'vitest';
import { BLADE_HIT } from '../art/combo-look';
import { grownCut } from './blade-effects';

describe('a cut of the blade', () => {
  it('lands bigger hit by hit: the sweep than the slash, and the slam brought down with the blade bigger still', () => {
    const [slash, sweep, slam] = (['slashA', 'sweepB', 'slam'] as const).map((kind) => grownCut(BLADE_HIT, kind));
    for (const [smaller, bigger] of [[slash!, sweep!], [sweep!, slam!]] as const) {
      expect(bigger.slash.length).toBeGreaterThan(smaller.slash.length);
      expect(bigger.sparks).toBeGreaterThan(smaller.sparks);
      expect(bigger.machineFlash).toBeGreaterThan(smaller.machineFlash);
      expect(bigger.shake).toBeGreaterThan(smaller.shake);
    }
  });
});
