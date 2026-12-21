import { describe, expect, it } from 'vitest';
import { aimRadius, aimStrength, flashStrength, type AimLineLook } from './aim-lines';

const LOOK: AimLineLook = { colour: 0, radius: [0.04, 0.01], strength: [0.2, 1], flash: { radius: 0.06, strength: 2, seconds: 0.1 } };

describe('an aiming line', () => {
  it('starts faint and loose, and tightens and brightens fastest just before the shot', () => {
    expect(aimStrength(LOOK, 0)).toBeCloseTo(0.2);
    expect(aimRadius(LOOK, 0)).toBeCloseTo(0.04);
    expect(aimStrength(LOOK, 0.5)).toBeCloseTo(0.4);
    expect(aimRadius(LOOK, 0.5)).toBeCloseTo(0.0325);
    expect(aimStrength(LOOK, 1)).toBeCloseTo(1);
    expect(aimRadius(LOOK, 1)).toBeCloseTo(0.01);
    expect(aimStrength(LOOK, 1.2)).toBeCloseTo(1);
  });

  it('flashes at full strength as the shot leaves and fades out', () => {
    expect(flashStrength(LOOK, 0.1)).toBeCloseTo(2);
    expect(flashStrength(LOOK, 0.05)).toBeCloseTo(1);
    expect(flashStrength(LOOK, 0)).toBe(0);
  });
});
