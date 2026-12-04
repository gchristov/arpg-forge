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
  it('lists how hard a blow lands under Impact, each slider from 0, changing the look and the rules in place', () => {
    const state = createGameState(unrecalledContent(), 1, LAB);
    const impact: PunchImpactLook = { ...PUNCH_IMPACT };
    const tunables = feelTunables(state, impact);
    const group = groupRuns(tunables).find((run) => run.group === 'Impact')!;
    expect(group.tunables.map((t) => t.label)).toEqual([
      'burst size', 'burst brightness', 'spark count', 'arc count', 'hit-stop seconds', 'screen kick', 'machine knock-back', 'machine jolt',
    ]);
    for (const t of group.tunables) expect(t.min).toBe(0);
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    const settings = state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings;
    const hitStop = settings.hitStop;
    set('spark count', 0);
    set('machine jolt', 2.5);
    set('hit-stop seconds', 0.1);
    expect([impact.sparks, impact.jolt, settings.hitStop]).toEqual([0, 2.5, 0.1]);
    settings.hitStop = hitStop;
  });
});
