import type { Vec2 } from '../core/math';
import type { TileMap } from './tile-map';

/** A light in the level. `colour` names an entry in the game's look, such as "warm". */
export interface LevelLight {
  x: number;
  y: number;
  radius: number;
  intensity: number;
  colour: string;
  /** How strongly it flickers, 0 for steady. */
  flicker: number;
  seed: number;
  /** Dark unless the game has this mark set on the level, such as during its alarm. */
  onlyWhen?: string;
  /** Pulses like a rotating beacon. */
  pulse?: boolean;
}

/** A doorway on the map, drawn as an opening; where it leads and when it opens are the game's. */
export interface Doorway {
  tx: number;
  ty: number;
}

/** A block of a building, `floors` storeys tall, over `width` by `depth` tiles from `x`, `y`. */
export interface BuildingPart {
  x: number;
  y: number;
  width: number;
  depth: number;
  floors: number;
}

/**
 * A building or other large block on the map, with a door the player walks to when it's tapped. `x`, `y`, `width`
 * and `depth` bound it; `parts`, if given, are the blocks it's made of, so it needn't be a plain box.
 */
export interface Structure {
  kind: string;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  door: { tx: number; ty: number };
  parts?: BuildingPart[];
  /** Where smoke rises, if anywhere. */
  chimney?: { tx: number; ty: number };
}

export interface Level {
  id: string;
  name: string;
  subtitle: string;
  outdoor: boolean;
  map: TileMap;
  start: Vec2;
  portals: Doorway[];
  lights: LevelLight[];
  structures: Structure[];
  /** The building it's a floor of, by name, for what a building's floors share, such as a game's alarm. */
  building?: string;
}
