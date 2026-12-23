import type { LevelContent } from '../rules/content';
import { roomFromRows, type RoomKey } from '../rules/rooms';
import { jumpToStep } from '../rules/shortcuts';
import type { GameState } from '../rules/state';
import { stepIndex } from '../rules/story-steps';
import { carry } from '../rules/weapons';
import { Ground, Prop } from '../content/tiles';
import type { WaveSettings } from '../extensions/waves';

/**
 * A practice arena for trying combat out, reached only at `#arena`: an open hall on the wall kit's grid, U-7 in the
 * middle with its fists and the EMP, and a cache (S) of patch kits and Pell's chainsaw, to take up. Machines come in
 * waves from the places marked C, each wave bigger and tougher than the last, and hunt U-7 down. No story runs here.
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
  S: { prop: Prop.Cache, solid: true, container: { gold: 0, healingItems: 3, weapon: 'chainsaw' } },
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
  const arena = roomFromRows({ id: ARENA, name: 'Practice Arena', subtitle: 'Machines come in waves', floor: Ground.Plate, rows: ROWS, key: KEY });
  arena.practice = true;
  return arena;
}

/** The story's step by which U-7 has the EMP, which the arena starts at. */
const ARMED = 'charged';

/**
 * Readies U-7 for the arena: as far on as the story gives it the EMP, unless a step was asked for, with its fists and
 * `weapon` too, in hand, if given (such as the chainsaw, which is otherwise in the arena's cache).
 */
export function readyForPractice(state: GameState, weapon: string | null): void {
  if (state.quest < stepIndex(state.rules.quest, ARMED)) jumpToStep(state, stepIndex(state.rules.quest, ARMED));
  armForPractice(state, weapon);
}

/**
 * Puts U-7's fists up, whatever the story gave it on the way, with `weapon` in hand as well if given, and takes that
 * weapon out of any cache so it isn't there twice.
 */
export function armForPractice(state: GameState, weapon: string | null): void {
  const { hero } = state;
  hero.weapon = null;
  hero.weapons = [];
  if (weapon === null || !state.rules.hero.weapons?.[weapon]) return;
  carry(state, weapon);
  for (const ls of Object.values(state.levels)) for (const c of ls.containers) if (c.weapon === weapon) delete c.weapon;
}
