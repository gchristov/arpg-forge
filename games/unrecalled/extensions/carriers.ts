import { unrecalled } from './unrecalled-state';
import { chance } from '../../../engine/core/rng';
import { currentLevel, type Enemy, type GameState } from '../rules/state';

/** What a kind of machine carries: the part, by its id, and the chance one of its kind carries it. */
export interface WreckSettings {
  part: string;
  chance: number;
}

/**
 * What a machine keeps in its memory about its part: 1 while it carries it, standing or as a wreck, and 0 once it
 * doesn't; not set until it has been rolled for.
 */
export const CARRIES = 'carriesPart';

/** The signal sent as U-7 takes a part, by Link or from a wreck, for the look and sound. */
export const PART_SIGNALS = { taken: 'partTaken' } as const;

const wreckSettingsOf = (state: GameState, kind: string): WreckSettings | undefined =>
  state.rules.enemies[kind]?.abilities?.wreck as WreckSettings | undefined;

/** The part this kind of machine carries, by its id, if any. */
export const partOf = (state: GameState, kind: string): string | undefined => wreckSettingsOf(state, kind)?.part;

/** Whether this standing machine carries its part. */
export const isCarrier = (e: Enemy): boolean => !e.dead && e.memory[CARRIES] === 1;

/** The part is out of the machine, taken or lost. */
export function losePart(e: Enemy): void {
  e.memory[CARRIES] = 0;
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
 * Decides which machines carry their part as they appear: once a step, after the machines have moved, every standing
 * machine on U-7's level not yet decided for carries its kind's part, by count where the level counts them
 * (`UnrecalledData.countedCarriers`) and otherwise by its kind's chance, with the rules' random numbers. While machines
 * can't die (`GameState.deathless`), or the level counts every machine as a carrier, every one carries its part, and
 * gets it back once it's taken, so Link can be tried on it again and again.
 */
export function markCarriers(state: GameState): void {
  const counted = unrecalled(state).countedCarriers[state.levelId];
  const every = state.deathless.enemies || counted?.every === 1;
  for (const e of currentLevel(state).enemies) {
    if (e.dead) continue;
    const settings = wreckSettingsOf(state, e.kind);
    if (every && settings) e.memory[CARRIES] = 1;
    if (e.memory[CARRIES] !== undefined) continue;
    e.memory[CARRIES] = settings !== undefined && (counted ? nextCounted(counted) : chance(state.rng, settings.chance)) ? 1 : 0;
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
