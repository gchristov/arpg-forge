import { describe, expect, it } from 'vitest';
import { groupRuns } from '../../../engine/ui/tuning-panel';
import { PUNCH_CHARGE, PUNCH_IMPACT } from '../art/look';
import { unrecalledContent } from '../content/world';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { LAB } from '../levels/lab';
import { createGameState } from '../rules/setup';
import { feelTunables } from './tuning';

describe('the tuning panel', () => {
  it('lists the wind-up and reach of the basic attack, changing its rules in place', () => {
    const state = createGameState(unrecalledContent(), 1, LAB);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE });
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
    const tunables = feelTunables(state, impact, { ...PUNCH_CHARGE });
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

  it('lists how the fist crackles under Charge, each slider from 0, changing the look in place', () => {
    const state = createGameState(unrecalledContent(), 1, LAB);
    const charge: PunchChargeLook = { ...PUNCH_CHARGE };
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, charge);
    const group = groupRuns(tunables).find((run) => run.group === 'Charge')!;
    expect(group.tunables.map((t) => t.label)).toEqual([
      'charge arcs', 'charge arc length', 'charge flicker', 'charge sparks', 'discharge bolt',
    ]);
    for (const t of group.tunables) expect([t.label, t.min]).toEqual([t.label, 0]);
    expect(group.tunables.find((t) => t.label === 'charge flicker')!.max).toBe(1);
    group.tunables.find((t) => t.label === 'charge arcs')!.set(12);
    group.tunables.find((t) => t.label === 'discharge bolt')!.set(0);
    expect([charge.arcs, charge.discharge]).toEqual([12, 0]);
  });
});
