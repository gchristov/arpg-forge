import type { Vec2 } from '../../../engine/core/math';
import type { Doorway, Level as MapLevel } from '../../../engine/world/level';

/**
 * A doorway that leads to another level: stepping onto its tile goes there. Arriving the other way, through this
 * portal, puts you at the tile's centre plus `stepOut`, just clear of the doorway.
 */
export interface Portal extends Doorway {
  to: string;
  stepOut: Vec2;
  /** Locked until the quest reaches this step, by name, so the way on waits for the story. */
  lockedUntilStep?: string;
}

/**
 * An alarm beacon on the wall, dark until its floor's alarm sounds: a glow reaching `radius` tiles, `intensity` bright at
 * its strongest, in the look's light colour named `colour`; `seed` sets where it is in its sweep.
 */
export interface Beacon {
  x: number;
  y: number;
  radius: number;
  intensity: number;
  colour: string;
  seed: number;
}

/** A level as this game plays it: the engine's map of it, with doorways that lead somewhere, and its alarm beacons. */
export interface Level extends MapLevel {
  portals: Portal[];
  beacons?: Beacon[];
}
