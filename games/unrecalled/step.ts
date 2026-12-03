import type { Vec2 } from '../../engine/core/math';
import { noticeApproaches } from './rules/approach';
import { moveEnemies, removeFadedEnemies } from './rules/enemies';
import { applyCommand, updateHeroMovement, updateHeroTimers } from './rules/hero';
import { steerHero } from './rules/steering';
import type { GameState, SimEvent, StepInput } from './rules/state';
import { advanceTransition, beginStep, enterPortalUnderHero, updateWorld, type Step } from './rules/step';
import { soundAlarms } from './extensions/calm-machines';
import { wrecks, type WreckRules } from './extensions/salvage';
import { slotsCommand, takeParts } from './extensions/slots';
import { punchCommand, updatePunches } from './extensions/punches';
import { unrecalled } from './extensions/unrecalled-state';
import { turnTowards } from './rules/walking';
import { waves } from './extensions/waves';
import { BODY_PARTS } from './content/parts';
import { ARENA, ARENA_WAVES, ARENA_WRECKS } from './levels/arena';

/** A wreck carrying a part stays half a minute, at most fifteen at once. */
export const WRECK_RULES: WreckRules = { seconds: 30, most: 15 };

/**
 * Unrecalled's rules each step: the engine's, with U-7 wearing parts in its body slots where it does and punching with
 * its fists, and the machines' alarm, the arena's waves and wrecks of the fallen by `wreckRules` (with the arena's own
 * parts) once the machines have moved, before the dead whose fade is over are cleared away.
 */
export function unrecalledStepWith(wreckRules: WreckRules): Step {
  const sendWaves = waves({ [ARENA]: ARENA_WAVES });
  const leaveWrecks = wrecks(wreckRules, { [ARENA]: ARENA_WRECKS });
  return (state, input, dt) => {
    const events = beginStep(state, dt);
    updateU7(state, input, dt, events);
    moveEnemies(state, dt, events);
    soundAlarms(state, events);
    sendWaves(state, dt, events);
    leaveWrecks(state);
    removeFadedEnemies(state);
    updateWorld(state, dt, events);
    return events;
  };
}

export const unrecalledStep = unrecalledStepWith(WRECK_RULES);

/**
 * The engine's `updateHero`, with U-7's body slots taking their commands and the parts it salvages, its punches taking
 * attack presses and walking's place while one is thrown, and U-7 turning towards where it's steered at its own pace.
 */
function updateU7(state: GameState, input: StepInput, dt: number, events: SimEvent[]): void {
  updateHeroTimers(state, dt, events);
  if (state.transition) return advanceTransition(state, dt, events);
  const steer = input.steer ?? null;
  const { hero } = state;
  rememberSteer(state, steer);
  for (const command of input.commands) {
    if (!slotsCommand(state, BODY_PARTS, command, events) && !punchCommand(state, command, events)) applyCommand(state, command, events);
  }
  if (!updatePunches(state, dt, events)) {
    const facingX = hero.facingX;
    const facingY = hero.facingY;
    steerHero(state, steer);
    updateHeroMovement(state, input.held, dt, events);
    const { turnSpeed } = state.rules.hero;
    if (turnSpeed !== undefined && state.steering && steer && hero.move === null && hero.targetId === null) {
      hero.facingX = facingX;
      hero.facingY = facingY;
      turnTowards(hero, steer.x, steer.y, turnSpeed * dt);
    }
  }
  takeParts(state, BODY_PARTS, events);
  enterPortalUnderHero(state, events);
  noticeApproaches(state, events);
}

function rememberSteer(state: GameState, steer: Vec2 | null): void {
  const remembered = unrecalled(state).steer;
  const length = steer ? Math.hypot(steer.x, steer.y) : 0;
  remembered.x = length === 0 ? 0 : steer!.x / length;
  remembered.y = length === 0 ? 0 : steer!.y / length;
}
