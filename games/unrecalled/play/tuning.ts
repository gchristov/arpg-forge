import { inGroup, tunable, type Tunable } from '../../../engine/ui/tuning-panel';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import type { DashSettings } from '../extensions/dash';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { LAB_MACHINE } from '../levels/lab';
import type { GameState } from '../rules/state';

/**
 * The numbers of how fighting feels that `?debug`'s tuning panel changes live, in the state's own rules, so a change
 * takes effect from the next step: U-7's basic attack, its walking and dash, and the feel lab's machine. U-7's walk
 * speed is its own, set from its rules as it starts. Under Impact, how hard a blow lands: its look (`impact`), which
 * applies from the next blow, and its hit-stop and knock-back.
 */
export function feelTunables(state: GameState, impact: PunchImpactLook): Tunable[] {
  const { hero, rules } = state;
  const attack = rules.hero.melee.attack?.[BASIC_ATTACK] as BasicAttackSettings | undefined;
  const dash = rules.hero.moves?.dash as DashSettings | undefined;
  const machine = rules.enemies[LAB_MACHINE];
  return [
    ...(attack
      ? [
          tunable('swing seconds', attack, 'swingSeconds', { min: 0.15, max: 1.2, step: 0.01 }),
          tunable('swing startup', attack, 'startup', { min: 0, max: 0.3, step: 0.01 }),
          tunable('swing rooted', attack, 'rooted', { min: 0, max: 0.6, step: 0.01 }),
          tunable('swing reach', attack, 'reach', { min: 0.3, max: 3, step: 0.05 }),
          tunable('swing arc', attack, 'arc', { min: 30, max: 360, step: 5 }),
          tunable('swing damage x', attack, 'power', { min: 0.2, max: 5, step: 0.1 }),
        ]
      : []),
    tunable('walk speed', hero, 'speed', { min: 1, max: 8, step: 0.1 }),
    ...(dash
      ? [
          tunable('dash distance', dash, 'distance', { min: 0.5, max: 6, step: 0.1 }),
          tunable('dash speed', dash, 'speed', { min: 4, max: 40, step: 0.5 }),
          tunable('dash cooldown', dash, 'cooldown', { min: 0, max: 3, step: 0.05 }),
        ]
      : []),
    ...(machine
      ? [
          tunable('machine walk speed', machine, 'speed', { min: 0, max: 5, step: 0.1 }),
          tunable('machine attack cooldown', machine, 'cooldown', { min: 0.2, max: 5, step: 0.05 }),
          // One number for its hit, in place of the range a hit's damage is rolled from.
          {
            label: 'machine damage per hit', min: 0, max: 60, step: 1,
            get: () => Math.round((machine.damage[0] + machine.damage[1]) / 2),
            set: (v: number) => (machine.damage = [v, v]),
          },
        ]
      : []),
    ...inGroup('Impact', [
      tunable('burst size', impact, 'burstSize', { min: 0, max: 4, step: 0.05 }),
      tunable('burst brightness', impact, 'burstBrightness', { min: 0, max: 4, step: 0.05 }),
      tunable('spark count', impact, 'sparks', { min: 0, max: 60, step: 1 }),
      tunable('arc count', impact, 'arcs', { min: 0, max: 10, step: 1 }),
      ...(attack ? [tunable('hit-stop seconds', attack, 'hitStop', { min: 0, max: 0.2, step: 0.005 })] : []),
      tunable('screen kick', impact, 'screenKick', { min: 0, max: 0.5, step: 0.01 }),
      ...(attack ? [tunable('machine knock-back', attack, 'knockback', { min: 0, max: 2, step: 0.05 })] : []),
      tunable('machine jolt', impact, 'jolt', { min: 0, max: 4, step: 0.05 }),
    ]),
  ];
}
