import { moveEnemies, removeFadedEnemies } from '../../engine/sim/enemies';
import { beginStep, updateHero, updateWorld, type Step } from '../../engine/sim/step';
import { soundAlarms } from './extensions/calm-machines';
import { wrecks, type WreckRules } from './extensions/salvage';
import { waves } from './extensions/waves';
import { ARENA, ARENA_WAVES } from './levels/arena';

/** A wreck carrying a part stays half a minute, at most fifteen at once. */
export const WRECK_RULES: WreckRules = { seconds: 30, most: 15 };

/**
 * Unrecalled's rules each step: the engine's, with the machines' alarm, the arena's waves and wrecks of the fallen
 * by `wreckRules` once the machines have moved, before the dead whose fade is over are cleared away.
 */
export function unrecalledStepWith(wreckRules: WreckRules): Step {
  const sendWaves = waves({ [ARENA]: ARENA_WAVES });
  const leaveWrecks = wrecks(wreckRules);
  return (state, input, dt) => {
    const events = beginStep(state, dt);
    updateHero(state, input, dt, events);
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
