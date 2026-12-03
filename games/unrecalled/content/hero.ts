import type { AreaSkill, HeroRules } from '../rules/content';
import type { BlastSettings } from '../extensions/blaster';
import type { CutSettings } from '../extensions/cutting';
import type { DashSettings } from '../extensions/dash';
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
 * U-7's numbers. It fights with its blaster, and Pell's chainsaw too once it has it, swapping between them; the
 * resource is charge, for the EMP, and healing items are patch kits.
 */
/** What U-7's weapons are called, and what attacking with each is called, on the HUD and over a dropped one. */
export const WEAPON_NAMES: Record<string, { name: string; attack: string }> = {
  blaster: { name: 'Blaster', attack: 'Blast' },
  chainsaw: { name: 'Chainsaw', attack: 'Cut' },
};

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
  melee: {
    cooldown: 0.55, swingSeconds: 0.3, reach: 1.35, engageRange: 1.0,
    critChance: 0.12, critMultiplier: 1.8, knockback: 0.18,
  },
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
    // The dash on the thrusters worn on U-7's back, in the practice arena: an evade, a few tiles the way it's going.
    dash: { cost: 20, distance: 3, speed: 4, seconds: 0.35 } satisfies DashSettings,
  },
  // The Foundry is four floors deep; getting back up at the floor's entrance keeps a death from costing the walk down.
  respawnAt: 'sameLevel',
};
