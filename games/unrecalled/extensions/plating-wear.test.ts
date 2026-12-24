import { describe, expect, it } from 'vitest';
import { armourAfter, wearMarksOf, type CrackLook, type WearMarks } from './plating-wear';

const CRACKS: CrackLook = { width: [0.04, 0.1], flakeFrom: 0.6, flakeShare: 0.3 };
const SECONDS = 0.2;
const FRAME = 1 / 60;

const marksAt = (left: number): WearMarks => wearMarksOf(left, CRACKS, { wear: 0, flake: 0, crackWidth: 0 });

/** How far armour is on after `frames` frames from `armour`, worn or not. */
function after(armour: number, worn: boolean, frames: number): number {
  for (let k = 0; k < frames; k++) armour = armourAfter(armour, worn, FRAME, SECONDS);
  return armour;
}

describe('the armour switch', () => {
  it('eases on over its time once worn, partway there before it, and stays fully on', () => {
    const partway = after(0, true, Math.floor(SECONDS / FRAME / 2));
    expect(partway).toBeGreaterThan(0);
    expect(partway).toBeLessThan(1);
    expect(after(0, true, Math.ceil(SECONDS / FRAME) + 1)).toBe(1);
    expect(after(1, true, 100)).toBe(1);
  });

  it('eases back off over its time once it breaks or comes off, and stays off', () => {
    const partway = after(1, false, Math.floor(SECONDS / FRAME / 2));
    expect(partway).toBeGreaterThan(0);
    expect(partway).toBeLessThan(1);
    expect(after(1, false, Math.ceil(SECONDS / FRAME) + 1)).toBe(0);
    expect(after(0, false, 100)).toBe(0);
  });

  it('turns back from partway without jumping', () => {
    const on = after(0, true, 3);
    expect(after(on, false, 1)).toBeLessThan(on);
    expect(after(on, false, 1)).toBeGreaterThan(0);
  });
});

describe('the wear on armour', () => {
  it('shows no cracks or chips while whole', () => {
    const whole = marksAt(1);
    expect(whole.wear).toBe(0);
    expect(whole.flake).toBe(0);
  });

  it('cracks more and wider the less of it is left', () => {
    const lefts = [1, 0.8, 0.5, 0.2, 0];
    const marks = lefts.map(marksAt);
    for (let k = 1; k < marks.length; k++) {
      expect(marks[k]!.wear).toBeGreaterThan(marks[k - 1]!.wear);
      expect(marks[k]!.crackWidth).toBeGreaterThan(marks[k - 1]!.crackWidth);
    }
  });

  it('only flakes near the end, more the nearer it is to breaking', () => {
    expect(marksAt(1 - CRACKS.flakeFrom).flake).toBe(0);
    expect(marksAt(0.8).flake).toBe(0);
    const near = marksAt(0.2).flake;
    expect(near).toBeGreaterThan(0);
    expect(marksAt(0).flake).toBeGreaterThan(near);
    expect(marksAt(0).flake).toBeLessThanOrEqual(CRACKS.flakeShare);
  });
});
