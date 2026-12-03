import type { AreaSkill, HeroRules } from '../rules/content';
import type { BlastSettings } from '../extensions/blaster';
import type { CutSettings } from '../extensions/cutting';
import type { DashSettings } from '../extensions/dash';
import type { PunchSettings } from '../extensions/punches';
import type { LinkSettings } from '../extensions/link';
import type { SalvageSettings } from '../extensions/salvage';

/**
 * Hits every machine around U-7 at once, throws them back and knocks them down for a few seconds: for when machines
 * close in. It doesn't finish them: it holds them down while U-7 cleans up with its arm weapon, whose hits earn the
 * charge. U-7 gets it from its old charging station.
 */
export const EMP: AreaSkill = {
  type: 'area', id: 'emp',
  // Only charge holds it back: the short cooldown just stops a double tap from spending twice.
  cost: 50, cooldown: 0.5, radius: 3.5, damage: [8, 12], damagePerLevel: 2, critChance: 0.1, critMultiplier: 1.5, knockback: 2,
  stun: 3,
};

/** The EMP's place in U-7's skills. */
export const EMP_SLOT = 0;

/**
 * How U-7 fights with its fists and dodges, every number in one place for tuning: seconds, and tiles from U-7's edge to
 * a machine's edge (U-7 stands 1.2 tiles tall; a tile is about a metre and a half).
 *
 * - `punches` (`extensions/punches.ts`): a combo of a quick jab that barely moves the machine, a stepping cross that
 *   lunges in after it, and a heavy finisher with a long, glowing wind-up that throws the machine back and knocks it
 *   down. `power` multiplies a roll of U-7's damage, `knockback` and `lunge` are in tiles.
 * - `dash` (`extensions/dash.ts`): always at hand; it cancels a punch's wind-up or recovery.
 * - `turnSpeed`: how fast U-7 turns to where it's steered, in radians a second; punches turn it at once.
 * - `finisherHitStop`: how long the whole game freezes as the finisher lands.
 */
export const U7_FIGHTING = {
  punches: {
    jab: { startup: 0.08, active: 0.08, recovery: 0.12, power: 1, knockback: 0.05, lunge: 0.25 },
    cross: { startup: 0.12, active: 0.08, recovery: 0.18, power: 1.4, knockback: 0.15, lunge: 0.6 },
    finisher: { startup: 0.32, active: 0.1, recovery: 0.35, power: 2.6, knockback: 1.4, lunge: 0.4, stagger: 0.6 },
    buffer: 0.2,
    resetAfter: 0.5,
    aim: { cone: 110, range: 2 },
    reach: 1.2,
    arc: 140,
    gapCloser: { upTo: 3, lunge: 2.4 },
    charge: 2.5,
  } satisfies PunchSettings,
  dash: { distance: 3, speed: 15, unharmed: 0.25, cooldown: 0.6 } satisfies DashSettings,
  turnSpeed: 18,
  finisherHitStop: 0.08,
};

/** What U-7's weapons are called, and what attacking with each is called, on the HUD and over a dropped one. */
export const WEAPON_NAMES: Record<string, { name: string; attack: string }> = {
  blaster: { name: 'Blaster', attack: 'Blast' },
  chainsaw: { name: 'Chainsaw', attack: 'Cut' },
};

/**
 * U-7's numbers. It fights with its fists until it has a weapon in hand: in the story its blaster, and Pell's chainsaw
 * too once it has it, swapping between them; the resource is charge, for the EMP, and healing items are patch kits.
 */
export const HERO: HeroRules = {
  radius: 0.28,
  speed: 3.7,
  facingX: 0.6,
  facingY: -0.8,
  health: 100,
  resource: 100,
  damage: [5, 9],
  xpForLevel2: 60,
  healingItems: 3,
  // Each hit of a weapon earns charge; on its own charge only trickles back.
  resourceRegen: 1,
  healthRegen: 2,
  healthRegenDelay: 5,
  levelUp: { xpGrowth: 1.5, health: 12, resource: 6, damage: [2, 3] },
  // Bare-handed it punches; the rest is for the chainsaw revving at thin air and for critical hits.
  melee: {
    cooldown: 0.55, swingSeconds: 0.3, reach: 1.35, engageRange: 1.0,
    critChance: 0.12, critMultiplier: 1.8, knockback: 0.18,
    attack: { punches: U7_FIGHTING.punches },
  },
  turnSpeed: U7_FIGHTING.turnSpeed,
  startingWeapon: 'blaster',
  weapons: {
    // The basic attack: three quick shots a second at a machine up to 4.5 tiles off, standing or walking, about 27
    // damage a second at first, each hit earning charge. Standing, it walks into range itself, so it takes over from
    // further out.
    blaster: {
      engageRange: 9, reach: 9,
      attack: {
        blast: { range: 4.5, shotsPerSecond: 3, speed: 18, power: 1.3, knockback: 0.05, charge: 2 } satisfies BlastSettings,
      },
    },
    // Close in, a combo of rips: two quick ones and a heavier one that knocks the machine back, about 48 damage a
    // second at first, each rip earning more charge than a shot.
    chainsaw: {
      attack: {
        cut: {
          ripSeconds: 0.28, charge: 2.5,
          rips: [{ power: 1.6, knockback: 0 }, { power: 1.6, knockback: 0 }, { power: 2.6, knockback: 0.3 }],
        } satisfies CutSettings,
      },
    },
  },
  // Its button and key are for `EMP_SLOT`.
  skills: [{ ...EMP, fromStep: 'charged' }],
  heal: { amount: 60, maxItems: 9 },
  attackAssistRange: 7,
  deathGoldLoss: 0.5,
  // Link, the finisher: a machine at a quarter of its health or less can be finished from a few tiles off, in a
  // lunge and just over half a second with U-7's hand in its core.
  moves: {
    link: { brokenBelow: 0.25, range: 3, lunge: 3.5, reach: 0.15, lungeSeconds: 0.8, seconds: 0.6, heal: 6 } satisfies LinkSettings,
    // Salvage: U-7 dashes to a wreck a few tiles off, and its part comes out as quickly as a finisher's.
    salvage: { range: 3, reach: 0.2, dash: 2.5, approachSeconds: 1, seconds: 0.6 } satisfies SalvageSettings,
    dash: U7_FIGHTING.dash,
  },
  // The Foundry is four floors deep; getting back up at the floor's entrance keeps a death from costing the walk down.
  respawnAt: 'sameLevel',
};
