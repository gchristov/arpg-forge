import { inGroup, tunable, type Tunable } from '../../../engine/ui/tuning-panel';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import type { DashSettings } from '../extensions/dash';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { LAB_MACHINE } from '../levels/lab';
import type { GameState } from '../rules/state';

/**
 * The numbers of how fighting feels that `?debug`'s tuning panel changes live, in the state's own rules, so a change
 * takes effect from the next step: U-7's basic attack, its walking and dash, and the feel lab's machine. U-7's walk
 * speed is its own, set from its rules as it starts. Under Impact, how hard a blow lands: its look (`impact`), from
 * the fist's glow as it winds up to the machine's flash, which applies from the next swing, and its hit-stop and
 * knock-back. Under Charge, how the fist crackles as it winds up (`charge`), from the next swing.
 */
export function feelTunables(state: GameState, impact: PunchImpactLook, charge: PunchChargeLook): Tunable[] {
  const { hero, rules } = state;
  const attack = rules.hero.melee.attack?.[BASIC_ATTACK] as BasicAttackSettings | undefined;
  const dash = rules.hero.moves?.dash as DashSettings | undefined;
  const machine = rules.enemies[LAB_MACHINE];
  return [
    ...(attack
      ? [
          tunable('swing seconds', attack, 'swingSeconds', { min: 0.15, max: 1.2, step: 0.01 }),
          tunable('wind-up seconds', attack, 'windUp', { min: 0, max: 0.5, step: 0.01 }),
          tunable('swing rooted', attack, 'rooted', { min: 0, max: 0.6, step: 0.01 }),
          tunable('reach', attack, 'reach', { min: 0.1, max: 1.5, step: 0.05 }),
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
      tunable('fist glow', impact, 'fistGlow', { min: 0, max: 4, step: 0.05 }),
      tunable('burst size', impact, 'burstSize', { min: 0, max: 8, step: 0.05 }),
      tunable('burst brightness', impact, 'burstBrightness', { min: 0, max: 8, step: 0.05 }),
      tunable('spark count', impact, 'sparks', { min: 0, max: 120, step: 1 }),
      tunable('arc count', impact, 'arcs', { min: 0, max: 20, step: 1 }),
      ...(attack ? [tunable('hit-stop seconds', attack, 'hitStop', { min: 0, max: 0.4, step: 0.005 })] : []),
      tunable('screen kick', impact, 'screenKick', { min: 0, max: 1, step: 0.01 }),
      ...(attack ? [tunable('machine knock-back', attack, 'knockback', { min: 0, max: 4, step: 0.05 })] : []),
      tunable('machine jolt', impact, 'jolt', { min: 0, max: 8, step: 0.05 }),
      tunable('machine flash', impact, 'machineFlash', { min: 0, max: 8, step: 0.1 }),
    ]),
    ...inGroup('Charge', [
      tunable('charge arcs', charge, 'arcs', { min: 0, max: 20, step: 1 }),
      tunable('charge arc length', charge, 'arcLength', { min: 0, max: 1.2, step: 0.01 }),
      tunable('charge flicker', charge, 'flicker', { min: 0, max: 1, step: 0.05 }),
      tunable('charge sparks', charge, 'windUpSparks', { min: 0, max: 40, step: 1 }),
      tunable('discharge bolt', charge, 'discharge', { min: 0, max: 3, step: 0.05 }),
    ]),
  ];
}
