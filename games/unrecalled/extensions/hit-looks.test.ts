import { describe, expect, it } from 'vitest';
import { BLADE_HIT, HIT_LOOKS } from '../art/combo-look';
import { grownCut } from './blade-effects';
import { PUNCH_IMPACT } from '../art/look';
import { U7_FIGHTING } from '../content/hero';
import { COMBO_HITS, FIST_HITS, hitSettings, type FistHit } from './combo';
import { fistGlowAt, hitLookOf, impactLookOf, type FistGlowAt } from './hit-looks';

const glowOf = (kind: FistHit, charge: number): FistGlowAt =>
  fistGlowAt(HIT_LOOKS[kind], charge, 1, 1, { size: 0, brightness: 0, reach: 0, light: 0, white: 0 });

/** Whether each of `values` is above the one before. */
const rising = (values: number[]): boolean => values.every((v, k) => k === 0 || v > values[k - 1]!);

describe('the combo building hit by hit', () => {
  it('goes jab, hook, slam with the fists, and jab, hook, slash, sweep, slam with the blade', () => {
    expect([...FIST_HITS]).toEqual(['punch', 'hook', 'slam']);
    expect([...COMBO_HITS]).toEqual(['punch', 'hook', 'slashA', 'sweepB', 'slam']);
  });

  it('deals more with each hit than the last, with the fists and, harder still, with the blade, the slam the most', () => {
    const { basicAttack: punch, combo } = U7_FIGHTING;
    const power = (kind: (typeof COMBO_HITS)[number], blade: boolean) => {
      const hit = hitSettings(punch, combo, kind);
      return hit.power * ((hit.blade || (blade && kind === 'slam')) ? combo.bladePower : 1);
    };
    const fists = FIST_HITS.map((kind) => power(kind, false));
    const withBlade = COMBO_HITS.map((kind) => power(kind, true));
    expect(rising(fists), String(fists)).toBe(true);
    expect(rising(withBlade), String(withBlade)).toBe(true);
    expect(withBlade[withBlade.length - 1]).toBeGreaterThan(fists[fists.length - 1]!);
  });

  it('lands the sweep bigger than the slash, as the punches build', () => {
    const [slash, sweep] = (['slashA', 'sweepB'] as const).map((kind) => grownCut(BLADE_HIT, kind));
    for (const key of ['sparks', 'arcs', 'machineFlash', 'shake'] as const) expect(sweep![key], key).toBeGreaterThan(slash![key]);
    expect(sweep!.slash.length).toBeGreaterThan(slash!.slash.length);
  });

  it('lands each hit with a bigger dome, harder kick and shake, and more sparks and arcs than the last', () => {
    const looks = FIST_HITS.map((kind) => impactLookOf(PUNCH_IMPACT, HIT_LOOKS[kind]));
    // The slam's dome is as wide as the area it hits.
    const slamRadius = U7_FIGHTING.combo.hits.slam.radius!;
    const domes = [looks[0]!.domeSize, looks[1]!.domeSize, slamRadius * 2 * HIT_LOOKS.slam.domeSize];
    expect(rising(domes), String(domes)).toBe(true);
    for (const key of ['domeBrightness', 'screenKick', 'screenShake', 'sparks', 'arcs', 'machineFlash', 'jolt'] as const) {
      expect(rising(looks.map((look) => look[key])), key).toBe(true);
    }
  });

  it('keeps the jab the base look of a blow, so the panel\'s Impact sliders and knobs are the jab\'s', () => {
    expect(impactLookOf(PUNCH_IMPACT, HIT_LOOKS.punch)).toEqual(PUNCH_IMPACT);
  });

  it('knocks a machine further back each hit: not at all on the jab, a shove on the hook, a throw on the slam', () => {
    const { basicAttack, combo } = U7_FIGHTING;
    const knockbacks = FIST_HITS.map((kind) => hitSettings(basicAttack, combo, kind).knockback);
    expect(knockbacks[0]).toBe(0);
    expect(knockbacks[1]).toBeCloseTo(0.3, 9);
    expect(knockbacks[2]).toBeGreaterThanOrEqual(0.6);
  });

  it('charges the fist bigger, brighter and whiter each hit, from the core\'s blue on the jab to white-hot on the slam', () => {
    const full = FIST_HITS.map((kind) => glowOf(kind, 1));
    for (const key of ['size', 'brightness', 'reach', 'light', 'white'] as const) {
      expect(rising(full.map((glow) => glow[key])), key).toBe(true);
    }
    expect(full[0]!.white).toBeLessThan(0.5);
    expect(full[2]!.white).toBe(1);
  });

  it('grows the glow over the wind-up, turning white only past the first part of it', () => {
    const start = glowOf('slam', 0);
    const end = glowOf('slam', 1);
    expect(end.size).toBeGreaterThan(start.size);
    expect(end.brightness).toBeGreaterThan(start.brightness);
    expect(start.white).toBe(0);
    expect(glowOf('slam', 0.4).white).toBe(0);
  });

  it('flashes the glow whiter on a surge of its flicker, and dims it with how much shows', () => {
    const out = (): FistGlowAt => ({ size: 0, brightness: 0, reach: 0, light: 0, white: 0 });
    const calm = fistGlowAt(HIT_LOOKS.punch, 0.2, 1, 1, out());
    const surge = fistGlowAt(HIT_LOOKS.punch, 0.2, 1.3, 1.3, out());
    const fading = fistGlowAt(HIT_LOOKS.punch, 0.2, 0.5, 1, out());
    expect(surge.white).toBeCloseTo(0.3, 9);
    expect(surge.brightness).toBeCloseTo(calm.brightness * 1.3, 9);
    expect(fading.brightness).toBeCloseTo(calm.brightness / 2, 9);
    expect(fading.size).toBe(calm.size);
  });

  it('rocks each machine its own way: the jab a flinch, the hook a turn, the slam a stagger, each harder and longer', () => {
    expect(FIST_HITS.map((kind) => HIT_LOOKS[kind].reaction)).toEqual(['flinch', 'turn', 'stagger']);
    expect(rising(FIST_HITS.map((kind) => HIT_LOOKS[kind].reactionStrength))).toBe(true);
    expect(rising(FIST_HITS.map((kind) => HIT_LOOKS[kind].reactionSeconds))).toBe(true);
  });

  it('takes a swing with no kind as the jab, as with no combo', () => {
    expect(hitLookOf(HIT_LOOKS, undefined)).toBe(HIT_LOOKS.punch);
    expect(hitLookOf(HIT_LOOKS, 'hook')).toBe(HIT_LOOKS.hook);
  });
});
