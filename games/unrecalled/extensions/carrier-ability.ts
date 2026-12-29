import type { EnemyAbility } from '../rules/abilities';
import type { CarrierSettings } from './carriers';

/**
 * Which machines of a kind carry a part, as its `carrier` settings in its `abilities`, read by `carriers`. A carrier
 * fights and dies as any machine does; its part comes from salvaging its wreck or Linking onto it (`wrecks.ts`,
 * `allies.ts`).
 */
export const CARRIER: EnemyAbility<CarrierSettings> = {};
