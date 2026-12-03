import type { LevelContent } from '../rules/content';
import { roomFromRows, type RoomKey } from '../rules/rooms';
import { jumpToStep } from '../rules/shortcuts';
import type { GameState } from '../rules/state';
import { stepIndex } from '../rules/story-steps';
import { BODY_PARTS } from '../content/parts';
import { Ground, Prop } from '../content/tiles';
import type { LevelWrecks } from '../extensions/salvage';
import { wear, wearNothing } from '../extensions/slots';
import type { WaveSettings } from '../extensions/waves';

/**
 * A practice arena for trying combat out, reached only at `#arena`: an open hall on the wall kit's grid, U-7 in the
 * middle with its blaster and Link, and a cache (S) of patch kits. Machines come in waves from the places
 * marked C, each wave bigger and tougher than the last, and hunt U-7 down; U-7 wears the parts it takes from their
 * wrecks (`extensions/slots.ts`). No story runs here.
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
 * eight seconds between them that patches U-7 up by nearly a third, for salvaging and catching its breath.
 */
export const ARENA_WAVES: WaveSettings = {
  rest: 8, restHeal: 0.3, groups: 1, moreEachWave: 1, strengthEachWave: 0.1, kinds: KINDS, points: WAVE_POINTS, minHeroDistance: 6,
};

/**
 * The parts the arena's machines leave in their wrecks, one of a kind's at random, so all four of U-7's slots can be
 * filled within a few waves: crawlers, which come in twos, carry thrusters for its back or plating for its chest;
 * loaders the chainsaw for its arm or the EMP for its shoulders; and sentries the blaster or the EMP.
 */
export const ARENA_WRECKS: LevelWrecks = {
  crawler: { parts: ['thrusters', 'plating'], chance: 0.35 },
  loader: { parts: ['chainsaw', 'emp'], chance: 0.7 },
  sentry: { parts: ['blaster', 'emp'], chance: 0.6 },
};

export function buildArena(): LevelContent {
  const arena = roomFromRows({ id: ARENA, name: 'Practice Arena', subtitle: 'Machines come in waves', floor: Ground.Plate, rows: ROWS, key: KEY });
  arena.practice = true;
  return arena;
}

/** The story's step by which U-7 has the EMP, which the arena starts at. */
const ARMED = 'charged';

/** The weapon U-7's arm wears at the start of the arena, unless another is asked for. */
export const ARENA_WEAPON = 'blaster';

/**
 * Readies U-7 for the arena: as far on as the story gives it the EMP, unless a step was asked for, so the EMP works
 * once it's worn, and wearing parts from then on, whatever the story gave it on the way: in its arm the part for
 * `weapon` (such as the chainsaw), or the blaster if there's none, and nothing in its other slots. Its arm always holds
 * a weapon from then on, since a part only ever swaps for another.
 */
export function readyForPractice(state: GameState, weapon: string = ARENA_WEAPON): void {
  if (state.quest < stepIndex(state.rules.quest, ARMED)) jumpToStep(state, stepIndex(state.rules.quest, ARMED));
  wearNothing(state);
  const armPart = (w: string) => Object.keys(BODY_PARTS).find((id) => BODY_PARTS[id]!.slot === 'arm' && BODY_PARTS[id]!.weapon === w);
  wear(state, BODY_PARTS, (armPart(weapon) ?? armPart(ARENA_WEAPON))!, []);
}
