import type { EnemyAbility } from '../rules/abilities';
import { basicAttackSettings } from './basic-attack';
import { isCarrier, type CarrierSettings } from './carriers';
import { justBroken } from './link';

/**
 * Which machines of a kind carry a part, as its `carrier` settings in its `abilities`, read by `carriers`. While U-7
 * fights with its basic attack, which Links, a hit never takes a machine carrying a part below just under broken, so
 * U-7's blows leave it standing for Link however many land, and only Link, taking the part first, kills it.
 */
export const CARRIER: EnemyAbility<CarrierSettings> = {
  leastHealth: ({ state, enemy }) => (isCarrier(enemy) && basicAttackSettings(state) !== null ? justBroken(state, enemy) : 0),
};
