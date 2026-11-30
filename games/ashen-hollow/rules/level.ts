import type { Vec2 } from '../../../engine/core/math';
import type { Doorway, Level as MapLevel, Structure as MapStructure } from '../../../engine/world/level';

/**
 * A doorway that leads to another level: stepping onto its tile goes there. Arriving the other way, through this
 * portal, puts you at the tile's centre plus `stepOut`, just clear of the doorway.
 */
export interface Portal extends Doorway {
  to: string;
  stepOut: Vec2;
}

/** A building as this game shows it: the engine's block on the map, with its name and where its smoke rises, if anywhere. */
export interface Structure extends MapStructure {
  name: string;
  chimney?: { tx: number; ty: number };
}

/** A level as this game plays it: the engine's map of it, with its name for the banner, and doorways that lead somewhere. */
export interface Level extends MapLevel {
  name: string;
  subtitle: string;
  outdoor: boolean;
  portals: Portal[];
  structures: Structure[];
}
