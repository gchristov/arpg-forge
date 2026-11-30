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
 * A building or other large block on the map, with its door drawn on the tile `door`. `x`, `y`, `width` and `depth`
 * bound it; `parts`, if given, are the blocks it's made of, so it needn't be a plain box.
 */
export interface Structure {
  kind: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  door: { tx: number; ty: number };
  parts?: BuildingPart[];
}

export interface Level {
  id: string;
  map: TileMap;
  start: Vec2;
  /** The doorways drawn on the map. */
  portals: Doorway[];
  lights: LevelLight[];
  structures: Structure[];
}
