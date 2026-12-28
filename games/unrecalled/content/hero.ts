import type { HeroRules } from '../rules/content';
import type { BasicAttackSettings } from '../extensions/basic-attack';
import type { ComboSettings } from '../extensions/combo';
import type { DashSettings } from '../extensions/dash';
import type { EnergySettings } from '../extensions/energy';
import type { LinkSettings } from '../extensions/link';
import type { PalmBlastSettings } from '../extensions/palm-blast';
import type { WreckSettings } from '../extensions/wrecks';
import type { AllySettings } from '../extensions/allies';

/**
 * How U-7 fights with its fists and the parts it wears, every number in one place for tuning: seconds, and tiles from
 * U-7's edge to a machine's edge (U-7 stands 1.2 tiles tall; a tile is about a metre and a half).
 *
 * - `basicAttack` (`extensions/basic-attack.ts`): Diablo III's way, a swing the moment attack is pressed and another
 *   every `swingSeconds` while it's held, each winding up its fist, then hitting every machine in a wide arc ahead
 *   with a knock. A press walks U-7 up close to the machine it aims at first.
 *   U-7 stands only for the swing, then walks freely. A press up to `buffer` seconds before it can swing again is kept
 *   for then.
 * - `combo` (`extensions/combo.ts`): the basic attack is the first hit of a combo on the same button, each press the
 *   next hit: a right hook, then, while U-7 wears the plasma blade, its slash and sweep, then the slam, its finisher,
 *   bare-handed, or brought down with the blade while it's worn, dealing `bladePower` times its damage. Every hit's
 *   numbers are as the punch's, with `radius` for the slam. Each fist's hit lands harder than the last: the jab doesn't
 *   move a machine, the hook shoves it and the slam throws it back.
 * - `dash` (`extensions/dash.ts`): while U-7 wears its thrusters; it cancels a swing.
 * - `palmBlast` (`extensions/palm-blast.ts`): while U-7 wears the palm blast, as often as its energy allows, aiming as
 *   far as a sentry notices U-7 from, and dealing every machine in the burst half as much again as the jab (1.8 times U-7's
 *   damage to the jab's 1.2). The bolt leaves the hand 0.41 s after the press, as U-7's arm thrusts out after lifting
 *   and charging, and U-7 stands until 0.15 s after that, so the cast plays whole, then walks on if it's still steered.
 * - `energy` (`extensions/energy.ts`): what U-7's hits and powers cost and how fast its core cools, Blade of Darkness's
 *   way, every attack drawing on it. A full core at level 1 holds 70: a fist combo (jab 4, hook 6, slam 10) costs 20, so
 *   it lasts about four of them, or one and an EMP (45), the EMP twice from level 4 (91); a blow of the blade costs 12, so a combo with the blade (46)
 *   about one and a half. It doesn't cool while U-7 fights; once it hasn't attacked or cast for 0.7 s it cools at a
 *   steady 12 a second, so about six seconds fill it from empty. Drained empty, it's overheated until it's cooled back
 *   to a third, about two seconds; meanwhile every press is a spent jab, at half the jab's damage and a
 *   quarter slower, which costs nothing and doesn't keep the core from resting. A dash costs 4, a sliver.
 * - `wrecks` (`extensions/wrecks.ts`): a machine that dies lies as a wreck for 9 s; walking over one, or pressing attack
 *   by it, salvages it, giving back 15 energy, about a fifth of a full core at level 1, and a carrier's part.
 * - `allies` (`extensions/allies.ts`): overriding a wreck from up to 3 tiles off, as far as Link reaches, costs 35
 *   energy, half a full core at level 1, and raises it as U-7's one ally.
 */
export const U7_FIGHTING = {
  basicAttack: {
    swingSeconds: 0.45, windUp: 0.18, rooted: 0.12, reach: 0.35, arc: 120, aim: { cone: 120, range: 2.5 },
    power: 1.2, knockback: 0, stepIn: 0.04, recoil: 0.025, buffer: 0.25,
  } satisfies BasicAttackSettings,
  combo: {
    resetAfter: 0.8, timeScale: 1, bladeReach: 0.75, bladePower: 1.5, finisherPower: 1,
    hits: {
      // Heavier than the jab, from the right, shoving the machine a little.
      hook: {
        swingSeconds: 0.5, windUp: 0.26, rooted: 0.14, reach: 0.4, arc: 120,
        power: 1.5, knockback: 0.3, stepIn: 0.06, recoil: 0.03,
      },
      // The blade reaches further and wider than a fist, so one swing can catch two or three machines.
      slashA: {
        blade: true, swingSeconds: 0.45, windUp: 0.2, rooted: 0.14, reach: 0.8, arc: 160,
        power: 1.3, knockback: 0, stepIn: 0.12, recoil: 0,
      },
      sweepB: {
        blade: true, swingSeconds: 0.5, windUp: 0.22, rooted: 0.16, reach: 0.8, arc: 200,
        power: 1.6, knockback: 0, stepIn: 0.1, recoil: 0,
      },
      // A leap and an overhead slam: a long wind-up, the most damage, every machine round where it lands, reaching
      // round behind U-7 too.
      slam: {
        swingSeconds: 1.1, windUp: 0.55, rooted: 0.4, reach: 0.6, arc: 360, radius: 1.9,
        power: 3, knockback: 0.7, stepIn: 0.4, recoil: 0.05,
      },
    },
  } satisfies ComboSettings as ComboSettings,
  dash: { distance: 3, speed: 15, unharmed: 0.25, cooldown: 0.6 } satisfies DashSettings,
  palmBlast: {
    range: 8, cone: 120, windUp: 0.41, followThrough: 0.15, near: 1.5, speed: 10, ahead: 5, radius: 2.5,
    stun: 2, power: 1.8,
  } satisfies PalmBlastSettings,
  energy: {
    most: 70, perLevel: 7, fistHits: { punch: 4, hook: 6, slam: 10 }, bladeHit: 12, palmBlast: 45, dash: 4,
    spentPower: 0.5, spentSlowdown: 1.25, fightingCooling: 0, restingCooling: 12, restAfter: 0.7, unlockAt: 0.33,
  } satisfies EnergySettings,
  wrecks: { seconds: 15, settleSeconds: 0.5, salvageEnergy: 15, salvageReach: 0.6 } satisfies WreckSettings,
  allies: { slots: 1, perLevel: 0, overrideEnergy: 35, overrideReach: 3 } satisfies AllySettings,
};

/** U-7's numbers. It fights with its fists and the parts it wears, and healing items are patch kits. */
export const HERO: HeroRules = {
  radius: 0.28,
  speed: 3.7,
  facingX: 0.6,
  facingY: -0.8,
  health: 100,
  damage: [5, 9],
  xpForLevel2: 60,
  healingItems: 3,
  healthRegen: 2,
  healthRegenDelay: 5,
  levelUp: { xpGrowth: 1.5, health: 20, damage: [2, 3] },
  // Its basic attack swings in place of the rules' own; the rest is for critical hits.
  melee: {
    cooldown: 0.55, swingSeconds: 0.3, reach: 1.35, engageRange: 1.0,
    critChance: 0.12, critMultiplier: 1.8, knockback: 0.18,
    attack: { basicAttack: { ...U7_FIGHTING.basicAttack, combo: U7_FIGHTING.combo } },
  },
  heal: { amount: 60, maxItems: 9 },
  attackAssistRange: 7,
  deathGoldLoss: 0.5,
  // Link, the finisher: a machine carrying a part, at a quarter of its health or less, is finished from a few tiles off
  // by the attack button: from further off U-7 first rushes up to it at `rushSpeed`, then draws back, drives in
  // faster and faster until its hand goes into the machine's core, and holds it there while the core drains, about
  // 0.8 s in all after the rush. The part is flung past the machine, out of U-7's reach, to be walked over and taken.
  moves: {
    link: {
      brokenBelow: 0.25, range: 3, reach: 0.15, rushSpeed: 15, driveFrom: 0.9, rushSeconds: 0.5,
      windUpSeconds: 0.15, lungeSeconds: 0.25, drive: 2.5, seconds: 0.4, heal: 6, fling: 0.9,
    } satisfies LinkSettings,
    dash: U7_FIGHTING.dash,
  },
  parts: { palmBlast: U7_FIGHTING.palmBlast },
  systems: { energy: U7_FIGHTING.energy, wrecks: U7_FIGHTING.wrecks, allies: U7_FIGHTING.allies },
};
