import type { Slots } from './slots';
import type { GameState } from '../rules/state';

/** How far the waves on one level have come: the wave last sent, and the game time the next comes at, while it waits. */
export interface WavesSoFar {
  wave: number;
  nextAt?: number;
}

/**
 * What Unrecalled keeps of its own, as plain data: the floors whose alarm is sounding, each level's waves, the part
 * each wreck carries or carried, by the machine's id, while its body lasts, U-7's body slots where it wears parts
 * (only in the practice arena, `extensions/slots.ts`), and the beat of its blaster's combo where it has one.
 */
export interface UnrecalledData {
  alarmed: Record<string, true>;
  waves: Record<string, WavesSoFar>;
  wreckParts: Record<number, string>;
  slots?: Slots;
  /** With the blaster's combo, its next beat and the game time it last fired (`extensions/blaster.ts`). */
  blasterBeat?: { next: number; firedAt: number };
}

export const newUnrecalledData = (): UnrecalledData => ({ alarmed: {}, waves: {}, wreckParts: {} });

/** Unrecalled's own part of the state, which its content starts with `newUnrecalledData`. */
export const unrecalled = (state: GameState): UnrecalledData => state.game as UnrecalledData;
