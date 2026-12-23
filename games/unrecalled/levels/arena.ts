import type { LevelContent } from '../rules/content';
import { roomFromRows, type RoomKey } from '../rules/rooms';
import { Ground, Prop } from '../content/tiles';

/**
 * The practice arena, where the game opens: an open hall on the wall kit's grid, U-7 in the middle with its fists, and
 * a cache (S) of patch kits to take up. No machines come on their own: they're added from `?debug`'s Tools panel.
 */
const ROWS = [
  '#################################',
  '#################################',
  '#####L#####L#####L#####L#####L###',
  '###...........................###',
  '###...........................###',
  '###...........................###',
  '##L...........................L##',
  '###...........................###',
  '###................S..........###',
  '###.............@.............###',
  '###...........................###',
  '###...........................###',
  '##L...........................L##',
  '###...........................###',
  '###...........................###',
  '###...........................###',
  '###...........................###',
  '#################################',
  '#################################',
  '#################################',
];

const KEY: Record<string, RoomKey> = {
  '.': {},
  '@': { heroStart: true },
  S: { prop: Prop.Cache, solid: true, container: { gold: 0, healingItems: 3 } },
  '#': { prop: Prop.Wall, frontProp: Prop.WallLow, solid: true },
  L: { prop: Prop.WallLight, solid: true, light: { radius: 3.6, intensity: 0.9, colour: 'cyan', flicker: 0.3, lean: 0.7 } },
};

export const ARENA = 'arena';

export function buildArena(): LevelContent {
  return roomFromRows({ id: ARENA, name: 'Practice Arena', subtitle: 'An empty floor to try fights out on', floor: Ground.Plate, rows: ROWS, key: KEY });
}
