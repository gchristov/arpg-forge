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
 * Decides which machines carry their part as they appear: once a step, after the machines have moved, every
 * standing machine on U-7's level not yet rolled for carries its kind's part by its kind's chance,
 * with the rules' random numbers. While machines can't die (`GameState.deathless`) or the arena's All carry parts
 * switch is on, every one carries its part, and gets it back once it's taken, so Link can be tried on it again and again.
 */
export function markCarriers(state: GameState): void {
  const every = state.deathless.enemies || unrecalled(state).arena.allCarry;
  for (const e of currentLevel(state).enemies) {
    if (e.dead) continue;
    const settings = wreckSettingsOf(state, e.kind);
    if (every && settings) e.memory[CARRIES] = 1;
    if (e.memory[CARRIES] !== undefined) continue;
    e.memory[CARRIES] = settings !== undefined && chance(state.rng, settings.chance) ? 1 : 0;
  }
}
