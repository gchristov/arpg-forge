import type { HeroRules } from '../rules/content';
import type { BasicAttackSettings } from '../extensions/basic-attack';
import type { ComboSettings } from '../extensions/combo';
import type { DashSettings } from '../extensions/dash';
import type { LinkSettings } from '../extensions/link';
import type { SalvageSettings } from '../extensions/salvage';

/**
 * How U-7 fights with its fists and dodges, every number in one place for tuning: seconds, and tiles from U-7's edge to
 * a machine's edge (U-7 stands 1.2 tiles tall; a tile is about a metre and a half).
 *
 * - `basicAttack` (`extensions/basic-attack.ts`): Diablo III's way, a swing the moment attack is pressed and another
 *   every `swingSeconds` while it's held, each winding up its fist, then hitting every machine in a wide arc ahead
 *   with a knock. A press walks U-7 up close to the machine it aims at first.
 *   U-7 stands only for the swing, then walks freely.
 * - `combo` (`extensions/combo.ts`): the basic attack is the first hit of a combo on the same button, each press the
 *   next hit: a right hook, then the plasma blade's swings, then a finisher. Every hit's numbers are as the punch's,
 *   with `radius` for the slam.
 * - `dash` (`extensions/dash.ts`): always at hand; it cancels a swing.
 */
export const U7_FIGHTING = {
  basicAttack: {
    swingSeconds: 0.45, windUp: 0.24, rooted: 0.12, reach: 0.35, arc: 120, aim: { cone: 120, range: 2.5 },
    power: 1.2, knockback: 0, stepIn: 0.04, recoil: 0.025,
  } satisfies BasicAttackSettings,
  combo: {
    resetAfter: 0.8, timeScale: 1, bladeReach: 0.75, finisherPower: 1,
    hits: {
      // A bit heavier than the punch, from the right.
      hook: {
        swingSeconds: 0.5, windUp: 0.26, rooted: 0.14, reach: 0.4, arc: 120,
        power: 1.5, knockback: 0, stepIn: 0.06, recoil: 0.03,
      },
      // The blade reaches further and wider than a fist, so one swing can catch two or three machines.
      slashA: {
        blade: true, swingSeconds: 0.45, windUp: 0.2, rooted: 0.14, reach: 0.8, arc: 160,
        power: 1.3, knockback: 0, stepIn: 0.12, recoil: 0,
      },
      sweepB: {
        blade: true, swingSeconds: 0.5, windUp: 0.22, rooted: 0.16, reach: 0.8, arc: 200,
        power: 1.3, knockback: 0, stepIn: 0.1, recoil: 0,
      },
      // A leap and an overhead slam: a long wind-up, the most damage, every machine round where it lands, reaching
      // round behind U-7 too.
      slamC: {
        blade: true, swingSeconds: 1.1, windUp: 0.55, rooted: 0.4, reach: 0.8, arc: 360, radius: 1.9,
        power: 3, knockback: 0.6, stepIn: 0.4, recoil: 0.05,
      },
    },
  } satisfies ComboSettings as ComboSettings,
  dash: { distance: 3, speed: 15, unharmed: 0.25, cooldown: 0.6 } satisfies DashSettings,
};

/** What the parts machines leave in their wrecks are called, by id, when one is taken. */
export const PART_NAMES: Record<string, string> = {
  plating: 'Crawler plating',
  claw: 'Loader claw',
  optics: 'Sentry optics',
};

/** U-7's numbers. It fights with its fists and its plasma blade, and healing items are patch kits. */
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
  // by the attack button: from further off U-7 first rushes up to it as fast as it dashes, then draws back, drives in
  // faster and faster until its hand goes into the machine's core, and holds it there while the core drains, about
  // 0.8 s in all after the rush.
  moves: {
    link: {
      brokenBelow: 0.25, range: 3, reach: 0.15, rushSpeed: U7_FIGHTING.dash.speed, driveFrom: 0.9, rushSeconds: 0.5,
      windUpSeconds: 0.15, lungeSeconds: 0.25, drive: 2.5, seconds: 0.4, heal: 6,
    } satisfies LinkSettings,
    // Salvage: U-7 dashes to a wreck a few tiles off, and its part comes out as quickly as a finisher's.
    salvage: { range: 3, reach: 0.2, dash: 2.5, approachSeconds: 1, seconds: 0.6 } satisfies SalvageSettings,
    dash: U7_FIGHTING.dash,
  },
};
