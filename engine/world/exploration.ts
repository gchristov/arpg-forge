import type { Vec2 } from '../core/math';
import { inBounds, tileIndex, type TileMap } from './tile-map';

/** Newly found ground fades in over about this long. */
const REVEAL_SECONDS = 0.4;
/** How far inside a tile its nearest point to the viewer is taken, so that point lies just within the tile. */
const NEAR_SIDE = 0.02;
/** Sight lines are checked this often along their length, in tiles. */
const SIGHT_STEP = 0.2;

interface LevelExploration {
  /** Whether the viewer has seen each tile. */
  found: Uint8Array;
  /** How far each tile has faded in, from 0 to 1. */
  shown: Float32Array;
  /** The tile the viewer last looked around from, so the search runs only when they move to another. */
  fromTile: number;
  /** Whether some tile is still fading in. */
  fading: boolean;
}

/**
 * What a viewer, such as the player's character, has found of each level, so the rest stays dark until they get there:
 * every tile within `range` tiles of them, in their line of sight, is found and stays found, fading in. Only what
 * `blocksSight` says blocks sight, such as walls, so nothing stays dark behind what can be seen past. Kept for every
 * level visited.
 */
export class Exploration {
  private readonly levels = new Map<string, LevelExploration>();

  /** Looks around from `viewer` on a level and fades in what they found, over `frameSeconds`; true if anything changed. */
  update(
    levelId: string, map: TileMap, viewer: Vec2, frameSeconds: number, range: number,
    blocksSight: (tx: number, ty: number) => boolean,
  ): boolean {
    let level = this.levels.get(levelId);
    if (!level) {
      level = { found: new Uint8Array(map.width * map.height), shown: new Float32Array(map.width * map.height), fromTile: -1, fading: false };
      this.levels.set(levelId, level);
    }
    const hx = Math.floor(viewer.x);
    const hy = Math.floor(viewer.y);
    const fromTile = inBounds(map, hx, hy) ? tileIndex(map, hx, hy) : -1;
    if (fromTile !== level.fromTile) {
      level.fromTile = fromTile;
      const reach = Math.ceil(range);
      for (let ty = hy - reach; ty <= hy + reach; ty++) {
        for (let tx = hx - reach; tx <= hx + reach; tx++) {
          if (!inBounds(map, tx, ty) || level.found[tileIndex(map, tx, ty)]) continue;
          if (Math.hypot(tx - hx, ty - hy) > range) continue;
          // Seen once the near side of the tile is in sight, so a wall counts as soon as its face shows.
          const nearX = Math.min(Math.max(viewer.x, tx + NEAR_SIDE), tx + 1 - NEAR_SIDE);
          const nearY = Math.min(Math.max(viewer.y, ty + NEAR_SIDE), ty + 1 - NEAR_SIDE);
          if (!clearSight(viewer.x, viewer.y, nearX, nearY, blocksSight)) continue;
          level.found[tileIndex(map, tx, ty)] = 1;
          level.fading = true;
        }
      }
    }
    if (!level.fading) return false;
    const step = frameSeconds / REVEAL_SECONDS;
    level.fading = false;
    for (let i = 0; i < level.found.length; i++) {
      if (!level.found[i] || level.shown[i] === 1) continue;
      level.shown[i] = Math.min(1, level.shown[i]! + step);
      if (level.shown[i]! < 1) level.fading = true;
    }
    return true;
  }

  /** How far each tile of a level has been revealed, from 0 to 1, by tile index; null for a level not yet visited. */
  shown(levelId: string): Float32Array | null {
    return this.levels.get(levelId)?.shown ?? null;
  }

  /** Whether the viewer has found the tile `tx`, `ty` of a level. */
  found(levelId: string, tx: number, ty: number, width: number): boolean {
    return Boolean(this.levels.get(levelId)?.found[ty * width + tx]);
  }
}

/** Whether nothing that blocks sight lies on the line from a to b, its ends aside. */
function clearSight(ax: number, ay: number, bx: number, by: number, blocksSight: (tx: number, ty: number) => boolean): boolean {
  const samples = Math.ceil(Math.hypot(bx - ax, by - ay) / SIGHT_STEP);
  for (let k = 1; k < samples; k++) {
    const t = k / samples;
    if (blocksSight(Math.floor(ax + (bx - ax) * t), Math.floor(ay + (by - ay) * t))) return false;
  }
  return true;
}
