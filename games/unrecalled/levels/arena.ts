import type { LevelContent } from '../rules/content';
import { roomFromRows, type RoomKey } from '../rules/rooms';
import { Ground, Prop } from '../content/tiles';
import type { WaveSettings } from '../extensions/waves';

/**
 * The practice arena, where the game opens: an open hall on the wall kit's grid, U-7 in the middle with its fists, and
 * a cache (S) of patch kits to take up. Machines come in waves from the places marked C, each wave bigger and tougher
 * than the last, and hunt U-7 down.
 */
const ROWS = [
  '#################################',
  '#################################',
  '#####L#####L#####L#####L#####L###',
  '###...........................###',
  '###...........................###',
  '###...........................###',
  '##L......C......C......C......L##',
  '###...........................###',
  '###................S..........###',
  '###.............@.............###',
  '###...........................###',
  '###...........................###',
  '##L......C.............C......L##',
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
  C: {},
  '@': { heroStart: true },
  S: { prop: Prop.Cache, solid: true, container: { gold: 0, healingItems: 3 } },
  '#': { prop: Prop.Wall, frontProp: Prop.WallLow, solid: true },
  L: { prop: Prop.WallLight, solid: true, light: { radius: 3.6, intensity: 0.9, colour: 'cyan', flicker: 0.3, lean: 0.7 } },
};

export const ARENA = 'arena';

const KINDS = ['crawler', 'loader', 'sentry'];

/** Where waves gather in the arena. */
const WAVE_POINTS = ROWS.flatMap((row, ty) => [...row].flatMap((ch, tx) => (ch === 'C' ? [{ tx, ty }] : [])));

/**
 * The arena's waves (`extensions/waves.ts`): one group first, one more each wave, each a tenth tougher, with a rest of
 * eight seconds between them that patches U-7 up by nearly a third, for catching its breath. Never more than two
 * loaders a wave, since a pack of them swinging together leaves no gap to fight back in.
 */
export const ARENA_WAVES: WaveSettings = {
  rest: 8, restHeal: 0.3, mostEachWave: { loader: 2 }, groups: 1, moreEachWave: 1, strengthEachWave: 0.1, kinds: KINDS, points: WAVE_POINTS, minHeroDistance: 6,
};

export function buildArena(): LevelContent {
  return roomFromRows({ id: ARENA, name: 'Practice Arena', subtitle: 'Machines come in waves', floor: Ground.Plate, rows: ROWS, key: KEY });
}
