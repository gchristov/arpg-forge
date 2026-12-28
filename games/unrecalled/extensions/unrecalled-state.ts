import type { Vec2 } from '../../../engine/core/math';
import { newBasicAttack, type BasicAttack } from './basic-attack';
import { newCombo, type Combo } from './combo';
import { newEnergy, type Energy } from './energy';
import type { CountedCarriers } from './carriers';
import type { SalvageMode } from './wrecks';
import { newPalmBlast, type PalmBlast } from './palm-blast';
import { newParts, type Parts } from './parts';
import { ARENA } from '../levels/arena';
import type { ArenaSwitch, GameState } from '../rules/state';

/**
 * What Unrecalled keeps of its own, as plain data: U-7's basic attack (`extensions/basic-attack.ts`) and where its combo
 * is (`extensions/combo.ts`), the game time its dash is ready again (`extensions/dash.ts`), the parts it wears and those
 * lying on the floor (`extensions/parts.ts`), its palm blast's cast and bolts in flight (`extensions/palm-blast.ts`), its
 * energy (`extensions/energy.ts`), the ground direction the player steers it this step, (0, 0) when not, whether the
 * arena's machines fight back (`extensions/arena-switches.ts`), and the levels that decide their carriers by count
 * rather than by chance, by level id (`extensions/carriers.ts`): the arena, one in five to start with; and how U-7
 * salvages wrecks (`extensions/wrecks.ts`), by walking over them to start with.
 */
export interface UnrecalledData {
  basicAttack: BasicAttack;
  combo: Combo;
  dashReadyAt: number;
  parts: Parts;
  palmBlast: PalmBlast;
  energy: Energy;
  steer: Vec2;
  arena: Record<Extract<ArenaSwitch, 'machinesFight'>, boolean>;
  countedCarriers: Record<string, CountedCarriers>;
  salvage: SalvageMode;
}

export const newUnrecalledData = (): UnrecalledData => ({
  basicAttack: newBasicAttack(), combo: newCombo(), dashReadyAt: 0, parts: newParts(), palmBlast: newPalmBlast(), energy: newEnergy(),
  steer: { x: 0, y: 0 },
  arena: { machinesFight: true },
  countedCarriers: { [ARENA]: { every: 5, counted: 0 } },
  salvage: 'walkOver',
});

/** Unrecalled's own part of the state, which its content starts with `newUnrecalledData`. */
export const unrecalled = (state: GameState): UnrecalledData => state.game as UnrecalledData;

/** The ground direction the player steers U-7 this step, if they do. */
export function steeredWay(state: GameState): Vec2 | null {
  const { steer } = unrecalled(state);
  return steer.x === 0 && steer.y === 0 ? null : steer;
}
