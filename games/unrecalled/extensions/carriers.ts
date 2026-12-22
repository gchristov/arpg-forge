import { chance } from '../../../engine/core/rng';
import type { EnemyAbility } from '../rules/abilities';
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

/**
 * The signals sent as U-7 takes a part, by Link or from a wreck, and as a part is lost with its machine, for the look
 * and sound.
 */
export const PART_SIGNALS = { taken: 'partTaken', lost: 'partLost' } as const;

const wreckSettingsOf =(state: GameState, kind: string): WreckSettings | undefined =>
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
 * What a machine kind carries, as its `wreck` settings in its `abilities`. The engine runs nothing for it; `carriers`
 * and `wrecks` read the settings.
 */
export const WRECK: EnemyAbility<WreckSettings> = {};

/**
 * Decides which machines carry their part as they appear: once a step, after the machines have moved and the waves
 * have come, every standing machine on U-7's level not yet rolled for carries its kind's part by its kind's chance,
 * with the rules' random numbers. On the levels in `always`, such as the feel lab, every machine carries one, and gets
 * it back once it's taken.
 */
export function carriers(always: readonly string[]): (state: GameState) => void {
  return (state) => {
    const every = always.includes(state.levelId);
    for (const e of currentLevel(state).enemies) {
      if (e.dead) continue;
      if (every && wreckSettingsOf(state, e.kind)) e.memory[CARRIES] = 1;
      if (e.memory[CARRIES] !== undefined) continue;
      const settings = wreckSettingsOf(state, e.kind);
      e.memory[CARRIES] = settings !== undefined && chance(state.rng, settings.chance) ? 1 : 0;
    }
  };
}
