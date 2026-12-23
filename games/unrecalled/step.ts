import type { Vec2 } from '../../engine/core/math';
import { moveEnemies, removeFadedEnemies } from './rules/enemies';
import { applyCommand, updateHeroMovement, updateHeroTimers } from './rules/hero';
import { steerHero } from './rules/steering';
import type { GameState, SimEvent, StepInput } from './rules/state';
import { beginStep, updateWorld, type Step } from './rules/step';
import { arenaCommand, arenaSwitch, holdMachines } from './extensions/arena-switches';
import { markCarriers } from './extensions/carriers';
import { wrecks, type WreckRules } from './extensions/salvage';
import { basicAttackCommand, updateBasicAttack } from './extensions/basic-attack';
import { unrecalled } from './extensions/unrecalled-state';
import { waves } from './extensions/waves';
import { ARENA, ARENA_WAVES } from './levels/arena';

/** A wreck carrying a part stays half a minute, at most fifteen at once. */
export const WRECK_RULES: WreckRules = { seconds: 30, most: 15 };

/**
 * Unrecalled's rules each step: the rules' own, with U-7 swinging its basic attack and the arena's switches and
 * buttons; the machines fighting, or standing where they are while they don't fight back; then the arena's waves,
 * which machines carry a part and wrecks of the fallen by `wreckRules`, before the dead whose fade is over are cleared
 * away.
 */
export function unrecalledStepWith(wreckRules: WreckRules): Step {
  const sendWaves = waves({ [ARENA]: ARENA_WAVES }, (state) => arenaSwitch(state, 'waves'));
  const leaveWrecks = wrecks(wreckRules);
  return (state, input, dt) => {
    const events = beginStep(state, dt);
    updateU7(state, input, dt, events);
    if (arenaSwitch(state, 'machinesFight')) moveEnemies(state, dt, events);
    else holdMachines(state, dt, events);
    sendWaves(state, dt, events);
    markCarriers(state);
    leaveWrecks(state);
    removeFadedEnemies(state);
    updateWorld(state, dt, events);
    return events;
  };
}

export const unrecalledStep = unrecalledStepWith(WRECK_RULES);

/**
 * The rules' `updateHero`, with the arena's commands and U-7's basic attack taking attack presses and walking's place
 * while it swings, and U-7 facing the way it walks at once.
 */
function updateU7(state: GameState, input: StepInput, dt: number, events: SimEvent[]): void {
  updateHeroTimers(state, dt, events);
  const steer = input.steer ?? null;
  const { hero } = state;
  rememberSteer(state, steer);
  for (const command of input.commands) {
    if (arenaCommand(state, command)) continue;
    if (basicAttackCommand(state, command, events)) continue;
    applyCommand(state, command, events);
  }
  const footing = updateBasicAttack(state, dt, events);
  if (footing !== 'stand') {
    const { x, y } = hero;
    // A press of attack walking U-7 into reach goes the way it aimed, along the steering, rather than steering letting go.
    steerHero(state, footing === 'closeIn' ? null : steer);
    updateHeroMovement(state, input.held, dt, events);
    if (hero.moving && hero.move === null) faceTheWayMoved(hero, x, y);
  }
}

/** U-7 faces the way it moved this step from (`x`, `y`), at once rather than turning towards it. */
function faceTheWayMoved(hero: GameState['hero'], x: number, y: number): void {
  const dx = hero.x - x;
  const dy = hero.y - y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return;
  hero.facingX = dx / length;
  hero.facingY = dy / length;
}

function rememberSteer(state: GameState, steer: Vec2 | null): void {
  const remembered = unrecalled(state).steer;
  const length = steer ? Math.hypot(steer.x, steer.y) : 0;
  remembered.x = length === 0 ? 0 : steer!.x / length;
  remembered.y = length === 0 ? 0 : steer!.y / length;
}
