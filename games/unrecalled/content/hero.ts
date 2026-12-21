import type { AreaSkill, HeroRules, ProjectileSkill } from '../rules/content';
import type { BasicAttackSettings } from '../extensions/basic-attack';
import type { BlastSettings } from '../extensions/blaster';
import type { ComboSettings } from '../extensions/combo';
import type { CutSettings } from '../extensions/cutting';
import type { DashSettings } from '../extensions/dash';
import type { LinkSettings } from '../extensions/link';
import type { SalvageSettings } from '../extensions/salvage';

/**
 * Hits every machine around U-7 at once, throws them back and knocks them down, for U-7's blaster to finish them:
 * for when machines close in. Expensive, so it's earned by holding the beam. U-7 gets it from its old charging station.
 */
export const EMP: AreaSkill = {
  type: 'area', id: 'emp',
  // Only charge holds it back: the short cooldown just stops a double tap from spending twice.
  cost: 50, cooldown: 0.5, radius: 3.5, damage: [18, 26], damagePerLevel: 3, critChance: 0.1, critMultiplier: 1.5, knockback: 2,
  stun: 3,
};

/** A bolt of charge the blaster fires straight ahead when there's no machine near to hold its beam on. */
export const BOLT: ProjectileSkill = {
  type: 'projectile', id: 'bolt',
  cost: 0, cooldown: 0.35, speed: 13, lifetime: 0.75, autoAimRange: 0,
  radius: 0.7, damage: [8, 12], damagePerLevel: 1, critChance: 0.1, critMultiplier: 1.5,
};

/** The EMP's place in U-7's skills. */
export const EMP_SLOT = 0;

/**
 * How U-7 fights with its fists and dodges, every number in one place for tuning: seconds, and tiles from U-7's edge to
 * a machine's edge (U-7 stands 1.2 tiles tall; a tile is about a metre and a half).
 *
 * - `basicAttack` (`extensions/basic-attack.ts`): Diablo III's way, a swing the moment attack is pressed and another
 *   every `swingSeconds` while it's held, each winding up its fist, then hitting every machine in a wide arc ahead
 *   with a knock. A press walks U-7 up close to the machine it aims at first.
 *   U-7 stands only for the swing, then walks freely.
 * - `combo` (`extensions/combo.ts`): the basic attack is the first hit of a chain on the same button, each press the
 *   next hit: a right hook, then the plasma blade's swings, then a finisher. Every hit's numbers are as the punch's,
 *   with `radius` for the slam, `hitTimes` for the flurry's blows after its first, and `lunge` for the lunge.
 * - `dash` (`extensions/dash.ts`): always at hand; it cancels a swing.
 */
export const U7_FIGHTING = {
  basicAttack: {
    swingSeconds: 0.45, windUp: 0.24, rooted: 0.12, reach: 0.35, arc: 120, aim: { cone: 120, range: 2.5 },
    power: 1.2, knockback: 0, charge: 2.5, stepIn: 0.04, recoil: 0.025,
  } satisfies BasicAttackSettings,
  combo: {
    chain: 'full', resetAfter: 0.8, tempo: 1, bladeReach: 0.75, finisherPower: 1,
    hits: {
      // A bit heavier than the punch, from the right.
      hook: {
        swingSeconds: 0.5, windUp: 0.26, rooted: 0.14, reach: 0.4, arc: 120,
        power: 1.5, knockback: 0, charge: 3, stepIn: 0.06, recoil: 0.03,
      },
      // The blade reaches further and wider than a fist, so one swing can catch two or three machines.
      slashA: {
        blade: true, swingSeconds: 0.45, windUp: 0.2, rooted: 0.14, reach: 0.8, arc: 160,
        power: 1.3, knockback: 0, charge: 2.5, stepIn: 0.12, recoil: 0,
      },
      sweepB: {
        blade: true, swingSeconds: 0.5, windUp: 0.22, rooted: 0.16, reach: 0.8, arc: 200,
        power: 1.3, knockback: 0, charge: 2.5, stepIn: 0.1, recoil: 0,
      },
      // A leap and an overhead slam: a long wind-up, the most damage, every machine round where it lands, reaching
      // round behind U-7 too.
      slamC: {
        blade: true, swingSeconds: 1.1, windUp: 0.55, rooted: 0.4, reach: 0.8, arc: 360, radius: 1.9,
        power: 3, knockback: 0.6, charge: 5, stepIn: 0.4, recoil: 0.05,
      },
      // Four blows along one long clip, at its swings (`HIT_CLIPS` in `art/combo-look.ts`), played at the pace its
      // wind-up sets.
      flurry: {
        blade: true, swingSeconds: 1.6, windUp: 0.18, rooted: 0.3, reach: 0.8, arc: 180, hitTimes: [0.37, 0.76, 1.06],
        power: 1.1, knockback: 0, charge: 2, stepIn: 0.1, recoil: 0,
      },
      // From up to 1.8 tiles off, a crouch, then 2 tiles forward through whatever is in the way.
      lunge: {
        blade: true, swingSeconds: 0.9, windUp: 0.3, rooted: 0.3, reach: 1.8, arc: 120,
        lunge: { distance: 2, speed: 12, cutWithin: 0.35 },
        power: 2.2, knockback: 0.3, charge: 4, stepIn: 0, recoil: 0,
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
  // Holding the blaster's beam on a machine siphons charge out of it, and each blow of U-7's fists earns some; on its
  // own charge only trickles back.
  resourceRegen: 1,
  healthRegen: 2,
  healthRegenDelay: 5,
  levelUp: { xpGrowth: 1.5, health: 12, resource: 6, damage: [2, 3] },
  // Bare-handed it swings its basic attack; the rest is for the chainsaw revving at thin air and for critical hits.
  melee: {
    cooldown: 0.55, swingSeconds: 0.3, reach: 1.35, engageRange: 1.0,
    critChance: 0.12, critMultiplier: 1.8, knockback: 0.18,
    attack: { basicAttack: { ...U7_FIGHTING.basicAttack, combo: U7_FIGHTING.combo } },
  },
  startingWeapon: 'blaster',
  weapons: {
    // A beam held on a machine from up to 4.5 tiles that builds charge as it burns, a dash in to finish one that's down,
    // and a free bolt straight ahead with nothing near. It walks into range itself, so it takes over from further out.
    blaster: {
      engageRange: 9, reach: 9,
      attack: {
        blast: {
          range: 4.5, power: 3.5, charge: 5, reportSeconds: 0.4, shot: 'bolt',
          // Left, right, a beat, then a one-armed blast into the core that knocks the machine back.
          strike: {
            reach: 0.6, dash: 2,
            combo: [{ power: 1.8, seconds: 0.12 }, { power: 1.8, seconds: 0.5 }, { power: 4.5, seconds: 0.5, knockback: 1.2 }],
          },
        } satisfies BlastSettings,
      },
    },
    // Keeps cutting for as long as it's in contact, at nearly four times the damage a second of punching, building
    // charge more slowly than the beam, and running in at twice its speed and tearing twice as hard into a machine the EMP has knocked down.
    chainsaw: { attack: { cut: { tickSeconds: 0.1, power: 3.7, charge: 3, downedPower: 2, downedDash: 2 } satisfies CutSettings } },
  },
  // The EMP first, at `EMP_SLOT`: the HUD's button and key are for it.
  skills: [{ ...EMP, fromStep: 'charged' }, BOLT],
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
