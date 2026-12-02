import type { EnemyType } from '../rules/content';
import type { WreckSettings } from '../extensions/salvage';

export interface UnrecalledEnemy extends EnemyType {
  name: string;
}

/**
 * The Foundry's machines: crawlers in packs, slow heavy loaders, sentries that shoot from range, and its boss. All but
 * the boss are calm (`extensions/calm-machines.ts`): they take U-7 for one of their own and keep working, until
 * something on their floor is hit.
 */
export const ENEMIES: Record<string, UnrecalledEnemy> = {
  crawler: {
    name: 'Crawler', hp: 36, damage: [3, 7], speed: 2.8, range: 0.8, cooldown: 0.9, windUp: 0.28, aggro: 6,
    xp: 10, drops: { gold: [2, 7], healingChance: 0.04 }, radius: 0.24, groupSize: 2,
    brain: { calm: {} },
    abilities: { wreck: { parts: ['plating'], chance: 0.3 } satisfies WreckSettings },
  },
  loader: {
    name: 'Loader', hp: 130, damage: [12, 18], speed: 1.5, range: 1.0, cooldown: 1.6, windUp: 0.55, aggro: 6,
    xp: 24, drops: { gold: [6, 14], healingChance: 0.1 }, radius: 0.4, groupSize: 1,
    brain: { calm: {} },
    abilities: { wreck: { parts: ['claw'], chance: 0.6 } satisfies WreckSettings },
  },
  sentry: {
    name: 'Sentry', hp: 55, damage: [7, 12], speed: 1.8, range: 6.5, ranged: true, cooldown: 2.0, windUp: 0.5,
    aggro: 8, xp: 20, drops: { gold: [5, 12], healingChance: 0.08 }, radius: 0.3, groupSize: 1,
    brain: { calm: {} },
    abilities: { wreck: { parts: ['optics'], chance: 0.5 } satisfies WreckSettings },
  },
  // For now a short fight with one attack, so the story is what's tried: it comes for U-7 on sight, and
  // neither slams nor calls in help.
  orderEngine: {
    name: 'The Order Engine', hp: 300, damage: [13, 21], speed: 1.4, range: 1.3, cooldown: 1.5, windUp: 0.55, aggro: 8,
    xp: 250, drops: { gold: [120, 160], healingChance: 1, extraHealingItems: 1 }, radius: 0.62, boss: true, groupSize: 1,
  },
};

/** Machines of a kind with at least this much health are big ones, such as loaders and the boss. */
const BIG_MACHINE_HP = 100;

/** Whether machines of `kind` are big ones, by their kind's own health. */
export const isBigMachine = (kind: string): boolean => (ENEMIES[kind]?.hp ?? 0) >= BIG_MACHINE_HP;
