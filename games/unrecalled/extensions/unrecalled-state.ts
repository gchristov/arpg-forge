import type { GameState } from '../../../engine/sim/state';

/** How far the waves on one level have come: the wave last sent, and the game time the next comes at, while it waits. */
export interface WavesSoFar {
  wave: number;
  nextAt?: number;
}

/** What Unrecalled keeps of its own, as plain data: the floors whose alarm is sounding, and each level's waves. */
export interface UnrecalledData {
  alarmed: Record<string, true>;
  waves: Record<string, WavesSoFar>;
}

export const newUnrecalledData = (): UnrecalledData => ({ alarmed: {}, waves: {} });

/** Unrecalled's own part of the state, which its content starts with `newUnrecalledData`. */
export const unrecalled = (state: GameState): UnrecalledData => state.game as UnrecalledData;
