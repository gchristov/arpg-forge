import type { HeroRules } from '../rules/content';
import type { BasicAttackSettings } from '../extensions/basic-attack';
import type { ComboSettings } from '../extensions/combo';
import type { LinkSettings } from '../extensions/link';
import type { SalvageSettings } from '../extensions/salvage';

/**
 * How U-7 fights with its fists, every number in one place for tuning: seconds, and tiles from U-7's edge to
 * a machine's edge (U-7 stands 1.2 tiles tall; a tile is about a metre and a half).
 *
 * - `basicAttack` (`extensions/basic-attack.ts`): Diablo III's way, a swing the moment attack is pressed and another
 *   every `swingSeconds` while it's held, each winding up its fist, then hitting every machine in a wide arc ahead
 *   with a knock. A press walks U-7 up close to the machine it aims at first.
 *   U-7 stands only for the swing, then walks freely. A press up to `buffer` seconds before it can swing again is kept
 *   for then.
 * - `combo` (`extensions/combo.ts`): the basic attack is the first hit of a combo on the same button, each press the
 *   next hit: a right hook, then a bare-handed slam, its finisher. Every hit's numbers are as the punch's, with
 *   `radius` for the slam. Each lands harder than the last: the jab doesn't move a machine, the hook shoves it and the
 *   slam throws it back.
 */
export const U7_FIGHTING = {
  basicAttack: {
    swingSeconds: 0.45, windUp: 0.18, rooted: 0.12, reach: 0.35, arc: 120, aim: { cone: 120, range: 2.5 },
    power: 1.2, knockback: 0, stepIn: 0.04, recoil: 0.025, buffer: 0.25,
  } satisfies BasicAttackSettings,
  combo: {
    resetAfter: 0.8, timeScale: 1, finisherPower: 1,
    hits: {
      // Heavier than the jab, from the right, shoving the machine a little.
      hook: {
        swingSeconds: 0.5, windUp: 0.26, rooted: 0.14, reach: 0.4, arc: 120,
        power: 1.5, knockback: 0.3, stepIn: 0.06, recoil: 0.03,
      },
      // A leap and an overhead slam: a long wind-up, the most damage, every machine round where it lands, reaching
      // round behind U-7 too.
      slam: {
        swingSeconds: 1.1, windUp: 0.55, rooted: 0.4, reach: 0.6, arc: 360, radius: 1.9,
        power: 3, knockback: 0.7, stepIn: 0.4, recoil: 0.05,
      },
    },
  } satisfies ComboSettings as ComboSettings,
};

/** What the parts machines leave in their wrecks are called, by id, when one is taken. */
export const PART_NAMES: Record<string, string> = {
  plating: 'Crawler plating',
  claw: 'Loader claw',
  optics: 'Sentry optics',
};

/** U-7's numbers. It fights with its fists, and healing items are patch kits. */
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
  // by the attack button: from further off U-7 first rushes up to it, then draws back, drives in
  // faster and faster until its hand goes into the machine's core, and holds it there while the core drains, about
  // 0.8 s in all after the rush.
  moves: {
    link: {
      brokenBelow: 0.25, range: 3, reach: 0.15, rushSpeed: 15, driveFrom: 0.9, rushSeconds: 0.5,
      windUpSeconds: 0.15, lungeSeconds: 0.25, drive: 2.5, seconds: 0.4, heal: 6,
    } satisfies LinkSettings,
    // Salvage: U-7 dashes to a wreck a few tiles off, and its part comes out as quickly as a finisher's.
    salvage: { range: 3, reach: 0.2, dash: 2.5, approachSeconds: 1, seconds: 0.6 } satisfies SalvageSettings,
  },
};
