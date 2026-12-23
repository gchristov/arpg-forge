import type { EnemyAbility } from '../rules/abilities';
import { basicAttackSettings } from './basic-attack';
import { isCarrier, type WreckSettings } from './carriers';
import { justBroken } from './link';

/**
 * What a machine kind carries, as its `wreck` settings in its `abilities`, read by `carriers` and `wrecks`. While U-7
 * fights with its basic attack, which Links, a hit never takes a machine carrying its part below just under broken, so
 * U-7's blows leave it standing for Link however many land, and only Link, taking the part first, kills it.
 */
export const WRECK: EnemyAbility<WreckSettings> = {
  leastHealth: ({ state, enemy }) => (isCarrier(enemy) && basicAttackSettings(state) !== null ? justBroken(state, enemy) : 0),
};
