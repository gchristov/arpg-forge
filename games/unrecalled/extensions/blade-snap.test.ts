import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../rules/state';
import { BladeSnap } from './blade-snap';
import { COMBO_SIGNALS } from './combo';

const signal = (name: string, actorId = 1, seconds?: number, scale?: number): SimEvent => ({
  type: 'Signal', name, x: 0, y: 0, actorId, seconds, scale,
});

describe('the blade snapping out', () => {
  it('snaps out over its time with a flash, shooting out fast and slowing as it locks, and folds back in over its own', () => {
    const snap = new BladeSnap(1, 0.08, 0.16, 0.1);
    expect(snap.react([signal(COMBO_SIGNALS.bladeOut)])).toBe('out');
    expect(snap.flash).toBe(1);
    snap.advance(0.04);
    // Halfway through its time it's seven eighths out.
    expect(snap.extension).toBeCloseTo(0.875, 9);
    snap.advance(0.1);
    expect([snap.extension, snap.flash]).toEqual([1, 0]);
    expect(snap.react([signal(COMBO_SIGNALS.bladeIn)])).toBe('in');
    snap.advance(0.08);
    expect(snap.extension).toBeCloseTo(0.875, 9);
    snap.advance(0.1);
    expect(snap.extension).toBe(0);
  });

  it('heeds only U-7\'s blade', () => {
    const snap = new BladeSnap(1, 0.08, 0.16, 0.1);
    expect(snap.react([signal(COMBO_SIGNALS.bladeOut, 2)])).toBe(null);
    snap.advance(0.1);
    expect(snap.extension).toBe(0);
  });

  it('comes out quicker when the wind-up it comes out in is too short, fully out just before the blow', () => {
    const snap = new BladeSnap(1, 0.22, 0.15, 0.1);
    snap.react([signal(COMBO_SIGNALS.bladeOut, 1, 0.1)]);
    snap.advance(0.085);
    expect(snap.extension).toBeCloseTo(1, 9);
  });

  it('keeps the reach it came out with as it folds away, whatever happens to the settings it came from', () => {
    const snap = new BladeSnap(1, 0.08, 0.16, 0.1);
    expect(snap.reach).toBe(1);
    snap.react([signal(COMBO_SIGNALS.bladeOut, 1, undefined, 1.5)]);
    snap.advance(0.1);
    expect(snap.reach).toBe(1.5);
    snap.react([signal(COMBO_SIGNALS.bladeIn)]);
    snap.advance(0.08);
    expect(snap.extension).toBeGreaterThan(0);
    expect(snap.reach).toBe(1.5);
  });
});
