import type { EnemyAbility } from '../rules/abilities';
import { basicAttackSettings } from './basic-attack';
import { isCarrier, type WreckSettings } from './carriers';
import { justBroken } from './link';

/**
 * What a machine kind carries, as its `wreck` settings in its `abilities`, read by `carriers` and `wrecks`. While U-7
 * fights with its fists, whose attack Links, a hit never takes a machine carrying its part below just under broken, so
 * U-7's blows and skills leave it standing for Link however many land, and only Link, taking the part first, kills it.
 * With a weapon in hand, which can't Link, its hits kill a carrier as any machine, its part staying in its wreck.
 * Bosses are never kept.
 */
export const WRECK: EnemyAbility<WreckSettings> = {
  leastHealth: ({ state, enemy, type }) =>
    isCarrier(enemy) && !type.boss && basicAttackSettings(state) !== null ? justBroken(state, enemy) : 0,
};
