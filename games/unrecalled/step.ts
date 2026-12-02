import { noticeApproaches } from './rules/approach';
import { moveEnemies, removeFadedEnemies } from './rules/enemies';
import { applyCommand, updateHeroMovement, updateHeroTimers } from './rules/hero';
import { steerHero } from './rules/steering';
import type { GameState, SimEvent, StepInput } from './rules/state';
import { advanceTransition, beginStep, enterPortalUnderHero, updateWorld, type Step } from './rules/step';
import { soundAlarms } from './extensions/calm-machines';
import { goForDownedAfterSkill } from './extensions/downed';
import { wrecks, type WreckRules } from './extensions/salvage';
import { slotsCommand, takeParts } from './extensions/slots';
import { waves } from './extensions/waves';
import { BODY_PARTS } from './content/parts';
import { ARENA, ARENA_WAVES, ARENA_WRECKS } from './levels/arena';

/** A wreck carrying a part stays half a minute, at most fifteen at once. */
export const WRECK_RULES: WreckRules = { seconds: 30, most: 15 };

/**
 * Unrecalled's rules each step: the engine's, with U-7 wearing parts in its body slots where it does, and going for a
 * machine that's down after each skill, and the machines' alarm, the arena's waves and wrecks of the fallen by
 * `wreckRules` (with the arena's own parts) once the machines have moved, before the dead whose fade is over are
 * cleared away.
 */
export function unrecalledStepWith(wreckRules: WreckRules): Step {
  const sendWaves = waves({ [ARENA]: ARENA_WAVES });
  const leaveWrecks = wrecks(wreckRules, { [ARENA]: ARENA_WRECKS });
  return (state, input, dt) => {
    const events = beginStep(state, dt);
    updateU7(state, input, dt, events);
    moveEnemies(state, dt, events);
    soundAlarms(state, events);
    sendWaves(state, events);
    leaveWrecks(state);
    removeFadedEnemies(state);
    updateWorld(state, dt, events);
    return events;
  };
}

export const unrecalledStep = unrecalledStepWith(WRECK_RULES);

/**
 * The engine's `updateHero`, with U-7's body slots taking their commands and the parts it salvages, and U-7 going for
 * a machine that's down straight after any command that used a skill.
 */
function updateU7(state: GameState, input: StepInput, dt: number, events: SimEvent[]): void {
  updateHeroTimers(state, dt, events);
  if (state.transition) return advanceTransition(state, dt, events);
  for (const command of input.commands) {
    const from = events.length;
    if (slotsCommand(state, BODY_PARTS, command, events)) continue;
    applyCommand(state, command, events);
    goForDownedAfterSkill(state, events.slice(from));
  }
  steerHero(state, input.steer ?? null);
  updateHeroMovement(state, input.held, dt, events);
  takeParts(state, BODY_PARTS, events);
  enterPortalUnderHero(state, events);
  noticeApproaches(state, events);
}
