import { describe, expect, it } from 'vitest';
import { beaconBrightness, drawBeacons } from './alarm-beacons';

describe('alarm beacons', () => {
  it('sweep between a third and full brightness', () => {
    const seen = Array.from({ length: 200 }, (_, k) => beaconBrightness(k / 100, 3));
    expect(Math.min(...seen)).toBeCloseTo(0.3);
    expect(Math.max(...seen)).toBeCloseTo(1, 2);
  });

  it('glow where they stand, in the look\'s colour, as bright as their sweep', () => {
    const glows: number[][] = [];
    const renderer = { glow: (...args: number[]) => glows.push(args) };
    drawBeacons(renderer, [{ x: 3.5, y: 1.2, radius: 9, intensity: 1.5, colour: 'alarm', seed: 7 }], (name) => (name === 'alarm' ? 0xff2020 : 0), 2);
    expect(glows).toEqual([[3.5, 1.2, 9, 0xff2020, 1.5 * beaconBrightness(2, 7)]]);
  });
});
