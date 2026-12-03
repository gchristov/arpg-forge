import type { LevelContent } from '../rules/content';
import { roomFromRows, type RoomKey } from '../rules/rooms';
import type { GameState } from '../rules/state';
import { BODY_PARTS } from '../content/parts';
import { Ground, Prop } from '../content/tiles';
import { wear } from '../extensions/slots';
import { readyForPractice } from './arena';

/**
 * A feel lab for tuning how fighting feels, reached only at `#lab`: an open hall like the arena's, U-7 in the middle and
 * one loader (M) that walks at it and fights back. Nobody dies here (the level is `deathless`): U-7's health stops at
 * 1 and the loader's refills before it would fall. No waves come and no story runs.
 */
const ROWS = [
  '#########################',
  '#########################',
  '#####L#####L#####L#######',
  '###...................###',
  '###...................###',
  '##L...................L##',
  '###.........M.........###',
  '###...................###',
  '###...................###',
  '###.........@.........###',
  '###...................###',
  '##L...................L##',
  '###...................###',
  '###...................###',
  '#########################',
  '#########################',
  '#########################',
];

/** The lab's machine: a loader, big and slow enough to read every hit on. */
export const LAB_MACHINE = 'loader';

const KEY: Record<string, RoomKey> = {
  '.': {},
  '@': { heroStart: true },
  M: { spawn: LAB_MACHINE },
  '#': { prop: Prop.Wall, frontProp: Prop.WallLow, solid: true },
  L: { prop: Prop.WallLight, solid: true, light: { radius: 3.6, intensity: 0.9, colour: 'cyan', flicker: 0.3, lean: 0.7 } },
};

export const LAB = 'lab';

export function buildLab(): LevelContent {
  const lab = roomFromRows({ id: LAB, name: 'Feel Lab', subtitle: 'Nothing dies here', floor: Ground.Plate, rows: ROWS, key: KEY });
  lab.level.deathless = true;
  lab.practice = true;
  return lab;
}

/** Readies U-7 for the lab as for the arena, with the EMP worn as well, so it can be tried from the start. */
export function readyForLab(state: GameState, weapon?: string): void {
  readyForPractice(state, weapon);
  wear(state, BODY_PARTS, 'emp', []);
}

/** In the lab U-7's charge is always full, so the EMP can be tried as often as it's ready. */
export function keepLabCharged(state: GameState): void {
  if (state.levelId !== LAB) return;
  state.hero.resource = state.hero.maxResource;
}
