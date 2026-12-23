import type { Vec2 } from '../../../engine/core/math';
import { newBasicAttack, type BasicAttack } from './basic-attack';
import { newCombo, type Combo } from './combo';
import type { ArenaSwitch, GameState } from '../rules/state';

/**
 * What Unrecalled keeps of its own, as plain data: U-7's basic attack (`extensions/basic-attack.ts`)
 * and where its combo is (`extensions/combo.ts`), the game time its dash is ready again (`extensions/dash.ts`), the
 * ground direction the player steers it this step, (0, 0) when not, and whether the arena's machines fight back (`extensions/arena-switches.ts`).
 */
export interface UnrecalledData {
  basicAttack: BasicAttack;
  combo: Combo;
  dashReadyAt: number;
  steer: Vec2;
  arena: Record<Extract<ArenaSwitch, 'machinesFight' | 'allCarry'>, boolean>;
}

export const newUnrecalledData = (): UnrecalledData => ({
  basicAttack: newBasicAttack(), combo: newCombo(), dashReadyAt: 0, steer: { x: 0, y: 0 },
  arena: { machinesFight: true, allCarry: false },
});

/** Unrecalled's own part of the state, which its content starts with `newUnrecalledData`. */
export const unrecalled = (state: GameState): UnrecalledData => state.game as UnrecalledData;

/** The ground direction the player steers U-7 this step, if they do. */
export function steeredWay(state: GameState): Vec2 | null {
  const { steer } = unrecalled(state);
  return steer.x === 0 && steer.y === 0 ? null : steer;
}
