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
 * speed is its own, set from its rules as it starts. Under Charge, how the fist glows and crackles as it winds up
 * (`charge`), from the next swing. Under Impact, how hard a blow lands: its look (`impact`), from the small EMP's dome
 * to the machine's flash, from the next swing, and in its rules its hit-stop, U-7's step into the blow and recoil, and
 * the machine's knock-back.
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
    ...inGroup('Charge', [
      tunable('fist glow', charge, 'fistGlow', { min: 0, max: 4, step: 0.05 }),
      tunable('charge arcs', charge, 'arcs', { min: 0, max: 20, step: 1 }),
      tunable('charge arc length', charge, 'arcLength', { min: 0, max: 1.2, step: 0.01 }),
      tunable('charge flicker', charge, 'flicker', { min: 0, max: 1, step: 0.05 }),
      tunable('charge sparks', charge, 'windUpSparks', { min: 0, max: 40, step: 1 }),
      tunable('discharge bolt', charge, 'discharge', { min: 0, max: 3, step: 0.05 }),
    ]),
    ...inGroup('Impact', [
      tunable('dome size', impact, 'domeSize', { min: 0, max: 4, step: 0.05 }),
      tunable('dome brightness', impact, 'domeBrightness', { min: 0, max: 5, step: 0.05 }),
      tunable('strike bolts', impact, 'strikes', { min: 0, max: 12, step: 1 }),
      tunable('arc count', impact, 'arcs', { min: 0, max: 20, step: 1 }),
      tunable('spark count', impact, 'sparks', { min: 0, max: 120, step: 1 }),
      tunable('dust', impact, 'dust', { min: 0, max: 3, step: 0.05 }),
      ...(attack ? [tunable('hit-stop seconds', attack, 'hitStop', { min: 0, max: 0.4, step: 0.005 })] : []),
      tunable('screen kick', impact, 'screenKick', { min: 0, max: 1, step: 0.01 }),
      tunable('screen shake', impact, 'screenShake', { min: 0, max: 1, step: 0.01 }),
      ...(attack
        ? [
            tunable('step-in', attack, 'stepIn', { min: 0, max: 0.6, step: 0.01 }),
            tunable('U-7 recoil', attack, 'recoil', { min: 0, max: 0.6, step: 0.01 }),
            tunable('machine knock-back', attack, 'knockback', { min: 0, max: 4, step: 0.05 }),
          ]
        : []),
      tunable('machine jolt', impact, 'jolt', { min: 0, max: 8, step: 0.05 }),
      tunable('machine flash', impact, 'machineFlash', { min: 0, max: 8, step: 0.1 }),
    ]),
  ];
}
