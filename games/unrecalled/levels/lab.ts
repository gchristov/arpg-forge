import type { LevelContent } from '../rules/content';
import { roomFromRows, type RoomKey } from '../rules/rooms';
import { currentLevel, type Command, type GameState } from '../rules/state';
import { Ground, Prop } from '../content/tiles';
import { breakMachine } from '../extensions/link';
import { unrecalled } from '../extensions/unrecalled-state';

/**
 * A feel lab for tuning how fighting feels, reached only at `#lab`: an open hall like the arena's, U-7 in the middle and
 * one loader (M) that walks at it and fights back. Nobody dies here (the level is `deathless`): U-7's health stops at
 * 1 and the loader's refills before it would fall. No waves come and no story runs: U-7 has its fists, and no EMP unless a
 * step is asked for. Held calm (`?calm`, or the debug panel's `calmLab`), the loader stands where it is facing U-7 and
 * doesn't fight, for trying Link over and over; `breakLabMachine` brings it down to just under broken.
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

/** In the lab U-7's charge is always full. */
export function keepLabCharged(state: GameState): void {
  if (state.levelId !== LAB) return;
  state.hero.resource = state.hero.maxResource;
}

/** Whether the lab's machines are held calm now: U-7 is in the lab and they've been calmed. */
export const labCalm = (state: GameState): boolean => state.levelId === LAB && unrecalled(state).labCalm;

/** Holds the lab's machines calm, or lets them fight again; it lasts while U-7 is in the lab. */
export function calmLab(state: GameState, on: boolean): void {
  unrecalled(state).labCalm = on;
}

/** Carries out the lab's own commands, `calmLab` and `breakLabMachine`, from the debug panel: whether it was one. */
export function labCommand(state: GameState, command: Command): boolean {
  if (command.type === 'calmLab') {
    calmLab(state, command.on);
    return true;
  }
  if (command.type !== 'breakLabMachine') return false;
  if (state.levelId === LAB) for (const e of currentLevel(state).enemies) breakMachine(state, e);
  return true;
}
