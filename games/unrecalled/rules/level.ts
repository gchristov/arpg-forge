import type { Vec2 } from '../../../engine/core/math';
import type { Doorway, Level as MapLevel } from '../../../engine/world/level';

/**
 * A doorway that leads to another level: stepping onto its tile goes there. Arriving the other way, through this
 * portal, puts you at the tile's centre plus `stepOut`, just clear of the doorway.
 */
export interface Portal extends Doorway {
  to: string;
  stepOut: Vec2;
  /** Shut while any enemy on its level is still standing, so the way on has to be fought for. */
  sealed?: boolean;
  /** Locked until the quest reaches this step, by name, so the way on waits for the story. */
  lockedUntilStep?: string;
}

/** A level as this game plays it: the engine's map of it, with doorways that lead somewhere. */
export interface Level extends MapLevel {
  portals: Portal[];
}
