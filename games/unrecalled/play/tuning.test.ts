import { describe, expect, it } from 'vitest';
import { groupRuns } from '../../../engine/ui/tuning-panel';
import { PUNCH_IMPACT } from '../art/look';
import { unrecalledContent } from '../content/world';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { LAB } from '../levels/lab';
import { createGameState } from '../rules/setup';
import { feelTunables } from './tuning';

describe('the tuning panel', () => {
  it('lists the wind-up and reach of the basic attack, changing its rules in place', () => {
    const state = createGameState(unrecalledContent(), 1, LAB);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT });
    const settings = state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings;
    const windUp = tunables.find((t) => t.label === 'wind-up seconds')!;
    const reach = tunables.find((t) => t.label === 'reach')!;
    expect([windUp.min, windUp.max, reach.min, reach.max]).toEqual([0, 0.5, 0.1, 1.5]);
    const before = { ...settings };
    windUp.set(0.3);
    reach.set(0.8);
    expect([settings.windUp, settings.reach]).toEqual([0.3, 0.8]);
    Object.assign(settings, before);
  });

  it('lists how hard a blow lands under Impact, each slider from 0, changing the look and the rules in place', () => {
    const state = createGameState(unrecalledContent(), 1, LAB);
    const impact: PunchImpactLook = { ...PUNCH_IMPACT };
    const tunables = feelTunables(state, impact);
    const group = groupRuns(tunables).find((run) => run.group === 'Impact')!;
    expect(group.tunables.map((t) => t.label)).toEqual([
      'fist glow', 'burst size', 'burst brightness', 'spark count', 'arc count', 'hit-stop seconds', 'screen kick',
      'machine knock-back', 'machine jolt', 'machine flash',
    ]);
    for (const t of group.tunables) {
      expect(t.min).toBe(0);
      // Room to push each well past where it starts.
      expect(t.max, t.label).toBeGreaterThanOrEqual(2 * t.get());
    }
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    const settings = state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings;
    const hitStop = settings.hitStop;
    set('spark count', 0);
    set('machine jolt', 2.5);
    set('machine flash', 5);
    set('hit-stop seconds', 0.1);
    expect([impact.sparks, impact.jolt, impact.machineFlash, settings.hitStop]).toEqual([0, 2.5, 5, 0.1]);
    settings.hitStop = hitStop;
  });
});
