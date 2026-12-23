import type { EnemyType } from '../rules/content';
import type { WreckSettings } from '../extensions/carriers';

/**
 * The machines: crawlers in packs, slow heavy loaders, and sentries that shoot from range, each fighting by the
 * standard brain and carrying a part by its own chance.
 */
export const ENEMIES: Record<string, EnemyType> = {
  crawler: {
    hp: 16, damage: [3, 7], speed: 2.8, range: 0.8, cooldown: 0.9, windUp: 0.28, aggro: 6,
    xp: 10, drops: { gold: [2, 7], healingChance: 0.12 }, radius: 0.24, groupSize: 2,
    abilities: { wreck: { part: 'plating', chance: 0.3 } satisfies WreckSettings },
  },
  loader: {
    hp: 60, damage: [12, 18], speed: 1.5, range: 1.0, cooldown: 1.6, windUp: 0.55, aggro: 6,
    xp: 24, drops: { gold: [6, 14], healingChance: 0.3 }, radius: 0.4, groupSize: 1,
    abilities: { wreck: { part: 'claw', chance: 0.6 } satisfies WreckSettings },
  },
  // It shoots from close enough to stand on screen as it does: on a phone held upright the view reaches about 2.9 tiles
  // either side of U-7, and from its full range the middle of a sentry beside U-7 stands about 2.6 tiles off.
  sentry: {
    hp: 28, damage: [5, 9], speed: 2.4, range: 2, ranged: true, cooldown: 2.0, windUp: 0.5,
    aggro: 8, xp: 20, drops: { gold: [5, 12], healingChance: 0.25 }, radius: 0.3, groupSize: 1,
    abilities: { wreck: { part: 'optics', chance: 0.5 } satisfies WreckSettings },
  },
};
