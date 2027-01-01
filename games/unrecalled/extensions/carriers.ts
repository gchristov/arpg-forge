import { unrecalled } from './unrecalled-state';
import { chance, pick } from '../../../engine/core/rng';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { wieldedPart } from './hunters';
import { dropPart, PART_IDS, type PartId } from './parts';

/** How likely a machine of a kind is to carry a part, by its `carrier` settings in its `abilities`. */
export interface CarrierSettings {
  chance: number;
}

/**
 * What a machine keeps in its memory about its part: 1 while it carries it and 0 once it doesn't, not set until it has
 * been rolled for; and which part it carries, by its place in `PART_IDS`.
 */
export const CARRIES = 'carriesPart';
const CARRIED = 'carriedPart';

const carrierSettingsOf = (state: GameState, kind: string): CarrierSettings | undefined =>
  state.rules.enemies[kind]?.abilities?.carrier as CarrierSettings | undefined;

/** Whether this standing machine carries a part. */
export const isCarrier = (e: Enemy): boolean => !e.dead && e.memory[CARRIES] === 1;

/** The part a machine carries, standing or fallen, if any. */
export const partCarried = (e: Enemy): PartId | null => (e.memory[CARRIES] === 1 ? (PART_IDS[e.memory[CARRIED] ?? -1] ?? null) : null);

/**
 * The part comes out of the machine and drops on the floor, thrown from it to (`toX`, `toY`), landing short of any wall
 * (`parts.ts`); nothing if it carries none.
 */
export function dropCarriedPart(state: GameState, e: Enemy, toX: number, toY: number, events: SimEvent[]): void {
  const part = partCarried(e);
  e.memory[CARRIES] = 0;
  if (part) dropPart(state, part, e.x, e.y, toX, toY, events);
}

/**
 * How a level decides its carriers by count rather than by chance: every `every`th machine with a part carries it, 0
 * meaning none does and 1 that all do, `counted` being how many have appeared since the last carrier, or since it was
 * last set.
 */
export interface CountedCarriers {
  every: number;
  counted: number;
}

/** Sets how a level counts its carriers, `every`th machine on, counting afresh so the next carrier is `every` machines on. */
export function countCarriers(state: GameState, levelId: string, every: number): void {
  unrecalled(state).countedCarriers[levelId] = { every, counted: 0 };
}

/**
 * Decides which machines carry a part as they appear: once a step, after the machines have moved, every standing
 * machine on U-7's level not yet decided for carries one if its kind can, by count where the level counts them
 * (`UnrecalledData.countedCarriers`) and otherwise by its kind's chance, and which part, any of `PART_IDS` alike, each
 * with the rules' random numbers. A hunter (`hunters.ts`) always carries the part it wields, whatever the count says,
 * and no other. While machines can't die (`GameState.deathless`), or the level counts every machine
 * as a carrier, every one carries a part, and gets it back once it's taken. A machine that falls still carrying its
 * part drops it where it falls, if its wreck (`wrecks.ts`) hasn't popped it out already as U-7 salvaged it.
 */
export function markCarriers(state: GameState, events: SimEvent[]): void {
  const counted = unrecalled(state).countedCarriers[state.levelId];
  const every = state.deathless.enemies || counted?.every === 1;
  for (const e of currentLevel(state).enemies) {
    if (e.dead) {
      if (e.memory[CARRIES] === 1 && e.remainsFor <= 0) dropCarriedPart(state, e, e.x, e.y, events);
      continue;
    }
    const was = e.memory[CARRIES];
    const wielded = wieldedPart(state, e.kind);
    if (wielded) {
      if (was === undefined) [e.memory[CARRIES], e.memory[CARRIED]] = [1, PART_IDS.indexOf(wielded)];
      continue;
    }
    const settings = carrierSettingsOf(state, e.kind);
    if (every && settings) e.memory[CARRIES] = 1;
    else if (was === undefined) {
      e.memory[CARRIES] = settings !== undefined && (counted ? nextCounted(counted) : chance(state.rng, settings.chance)) ? 1 : 0;
    }
    if (e.memory[CARRIES] === 1 && was !== 1) e.memory[CARRIED] = PART_IDS.indexOf(pick(state.rng, PART_IDS));
  }
}

/** Counts one more machine with a part: whether it's the one that carries it. */
function nextCounted(counted: CountedCarriers): boolean {
  if (counted.every === 0) return false;
  counted.counted += 1;
  if (counted.counted < counted.every) return false;
  counted.counted = 0;
  return true;
}
