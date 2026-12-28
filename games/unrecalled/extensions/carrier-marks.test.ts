import { describe, expect, it } from 'vitest';
import { CARRIER_LOOK } from '../art/look';
import { carrierGlow, type CarrierGlow } from './carrier-marks';
import { isCarrier } from './carriers';
import { partsArena, play } from './parts-testing';
import { machineLook } from '../play/world-view';
import { currentLevel } from '../rules/state';
import { DT } from '../rules/testing';

const glowAt = (broken: boolean, drained: number, time: number): CarrierGlow =>
  carrierGlow(CARRIER_LOOK, broken, drained, time, { size: 0, strength: 0, light: 0 });

describe('a carrier\'s glow', () => {
  const period = 1 / CARRIER_LOOK.pulseHz;

  it('holds steady while the machine is whole', () => {
    expect(glowAt(false, 0, 0)).toEqual(glowAt(false, 0, period / 2));
    expect(glowAt(false, 0, 0).strength).toBe(CARRIER_LOOK.strength);
  });

  it('pulses bigger and brighter once the machine is broken, peaking halfway through each pulse', () => {
    const low = glowAt(true, 0, 0);
    const peak = glowAt(true, 0, period / 2);
    expect(low).toEqual(glowAt(false, 0, 0));
    expect(peak.size).toBeCloseTo(CARRIER_LOOK.size * CARRIER_LOOK.brokenSize);
    expect(peak.strength).toBeCloseTo(CARRIER_LOOK.strength * CARRIER_LOOK.brokenStrength);
    expect(peak.light).toBeGreaterThan(low.light);
  });

  it('drains away as Link drains the core', () => {
    expect(glowAt(true, 0.5, 0).strength).toBeCloseTo(CARRIER_LOOK.strength / 2);
    expect(glowAt(true, 1, period / 2)).toMatchObject({ strength: 0, light: 0 });
  });
});

describe('a carrier', () => {
  it('looks like any other machine of its kind: no glow, and drawn in its kind\'s own look', () => {
    const state = partsArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'dummy', x: 8, y: 7 }]);
    play(state, DT);
    const [carrier, ordinary] = currentLevel(state).enemies;
    expect([isCarrier(carrier!), isCarrier(ordinary!)]).toEqual([true, false]);
    expect(CARRIER_LOOK.shown).toBe(false);
    expect([machineLook(carrier!), machineLook(ordinary!)]).toEqual(['brute', 'dummy']);
  });
});
