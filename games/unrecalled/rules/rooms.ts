import type { Vec2 } from '../../../engine/core/math';
import type { LevelLight } from '../../../engine/world/level';
import type { Level } from './level';
import { createTileMap, setProp, tileIndex } from '../../../engine/world/tile-map';
import type { Container, Crowd, LevelContent } from './content';

/** What one character in a room's rows puts on its tile. Characters missing from the key are an error. */
export interface RoomKey {
  /** Ground kind for the tile, instead of the room's floor. */
  ground?: number;
  prop?: number;
  solid?: boolean;
  /** The prop used instead on the room's front edges (bottom and right), such as a low wall the camera sees over. */
  frontProp?: number;
  /** A light on the tile. */
  light?: Omit<LevelLight, 'x' | 'y' | 'seed'> & Placing;
  /** The hero starts here. */
  heroStart?: boolean;
  /** An enemy of this kind spawns here. */
  spawn?: string;
  /**
   * A crowd of enemies centred here, drawn as its own rows of the key's spawn characters, `.` for none: the middle of
   * its rows (rounded down) on this tile.
   */
  crowd?: { id: string; rows: readonly string[] };
  /** A container, such as a chest, holding this much. */
  container?: Pick<Container, 'gold' | 'healingItems'>;
}

/**
 * Where on its tile a light goes: at the centre, moved by `offset`. `lean` pulls it that far into the room when the tile
 * is on the room's edge, such as a torch on a wall.
 */
interface Placing {
  offset?: Vec2;
  lean?: number;
}

export interface RoomSpec {
  id: string;
  name: string;
  subtitle: string;
  /** Ground kind for every tile. */
  floor: number;
  /** One string per row of tiles, every row the same length; each character is looked up in `key`. */
  rows: readonly string[];
  key: Readonly<Record<string, RoomKey>>;
}

/** An indoor level drawn as text: a game writes its rooms as rows of characters and says what each one means. */
export function roomFromRows(spec: RoomSpec): LevelContent {
  const { rows } = spec;
  const width = rows[0]!.length;
  const height = rows.length;
  const map = createTileMap(width, height);
  map.ground.fill(spec.floor);
  const level: Level = {
    id: spec.id, name: spec.name, subtitle: spec.subtitle, map, start: { x: 0, y: 0 }, portals: [], lights: [], structures: [],
  };
  const room: LevelContent = { level, spawns: [], crowds: [], containers: [] };

  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`${spec.id}: row ${y} is ${row.length} wide, not ${width}`);
    for (let x = 0; x < width; x++) {
      const ch = row[x]!;
      const key = spec.key[ch];
      if (!key) throw new Error(`${spec.id}: nothing in the key for "${ch}" at (${x}, ${y})`);
      const i = tileIndex(map, x, y);
      if (key.ground !== undefined) map.ground[i] = key.ground;
      const atFront = x === width - 1 || y === height - 1;
      const prop = atFront && key.frontProp !== undefined ? key.frontProp : key.prop;
      if (prop !== undefined || key.solid) setProp(map, x, y, prop ?? 0, Boolean(key.solid));
      if (key.light) {
        const { offset, lean = 0, ...light } = key.light;
        level.lights.push({
          ...light,
          x: x + 0.5 + (offset?.x ?? 0) + (x === 0 ? lean : x === width - 1 ? -lean : 0),
          y: y + 0.5 + (offset?.y ?? 0) + (y === 0 ? lean : y === height - 1 ? -lean : 0),
          seed: i,
        });
      }
      if (key.heroStart) level.start = { x: x + 0.5, y: y + 0.5 };
      if (key.spawn) room.spawns.push({ kind: key.spawn, x: x + 0.5, y: y + 0.5 });
      if (key.container) room.containers!.push({ tx: x, ty: y, ...key.container });
      if (key.crowd) room.crowds!.push(crowdAt(spec, key.crowd, x, y));
    }
  });
  return room;
}

function crowdAt(spec: RoomSpec, crowd: NonNullable<RoomKey['crowd']>, x: number, y: number): Crowd {
  const { rows } = crowd;
  const left = x - Math.floor(rows[0]!.length / 2);
  const top = y - Math.floor(rows.length / 2);
  const spawns = rows.flatMap((row, dy) => [...row].flatMap((ch, dx) => {
    if (ch === '.') return [];
    const kind = spec.key[ch]?.spawn;
    if (!kind) throw new Error(`${spec.id}: crowd "${crowd.id}" has "${ch}", which spawns nothing`);
    return [{ kind, x: left + dx + 0.5, y: top + dy + 0.5 }];
  }));
  return { id: crowd.id, spawns };
}
