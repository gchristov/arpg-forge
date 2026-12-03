import type { Vec2 } from '../../../engine/core/math';
import type { Slots } from './slots';
import { newBasicAttack, type BasicAttack } from './basic-attack';
import type { GameState } from '../rules/state';

/** How far the waves on one level have come: the wave last sent, and the game time the next comes at, while it waits. */
export interface WavesSoFar {
  wave: number;
  nextAt?: number;
}

/**
 * What Unrecalled keeps of its own, as plain data: the floors whose alarm is sounding, each level's waves, the part
 * each wreck carries or carried, by the machine's id, while its body lasts, U-7's body slots where it wears parts
 * (only in practice levels, `extensions/slots.ts`), its basic attack (`extensions/basic-attack.ts`), the game time
 * its dash is ready again (`extensions/dash.ts`), and the ground direction the player steers it this step, (0, 0) when
 * not.
 */
export interface UnrecalledData {
  alarmed: Record<string, true>;
  waves: Record<string, WavesSoFar>;
  wreckParts: Record<number, string>;
  slots?: Slots;
  basicAttack: BasicAttack;
  dashReadyAt: number;
  steer: Vec2;
}

export const newUnrecalledData = (): UnrecalledData => ({
  alarmed: {}, waves: {}, wreckParts: {}, basicAttack: newBasicAttack(), dashReadyAt: 0, steer: { x: 0, y: 0 },
});

/** Unrecalled's own part of the state, which its content starts with `newUnrecalledData`. */
export const unrecalled = (state: GameState): UnrecalledData => state.game as UnrecalledData;

/** The ground direction the player steers U-7 this step, if they do. */
export function steeredWay(state: GameState): Vec2 | null {
  const { steer } = unrecalled(state);
  return steer.x === 0 && steer.y === 0 ? null : steer;
}
