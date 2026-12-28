import type { EnemyAbility } from '../rules/abilities';
import type { CarrierSettings } from './carriers';

/**
 * Which machines of a kind carry a part, as its `carrier` settings in its `abilities`, read by `carriers`. A carrier
 * fights and dies as any machine does; its part comes from Linking with it while it's broken, or from salvaging its
 * wreck (`wrecks.ts`).
 */
export const CARRIER: EnemyAbility<CarrierSettings> = {};
