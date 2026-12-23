import type { Vec2 } from '../../engine/core/math';
import { noticeApproaches } from './rules/approach';
import { moveEnemies, removeFadedEnemies } from './rules/enemies';
import { applyCommand, updateHeroMovement, updateHeroTimers } from './rules/hero';
import { steerHero } from './rules/steering';
import type { GameState, SimEvent, StepInput } from './rules/state';
import { advanceTransition, beginStep, enterPortalUnderHero, updateWorld, type Step } from './rules/step';
import { soundAlarms } from './extensions/calm-machines';
import { goForDownedAfterSkill } from './extensions/downed';
import { carriers } from './extensions/carriers';
import { linking } from './extensions/link';
import { wrecks, type WreckRules } from './extensions/salvage';
import { basicAttackCommand, updateBasicAttack } from './extensions/basic-attack';
import { unrecalled } from './extensions/unrecalled-state';
import { waves } from './extensions/waves';
import { ARENA, ARENA_WAVES } from './levels/arena';
import { keepLabCharged, LAB, labCommand } from './levels/lab';

/** A wreck carrying a part stays half a minute, at most fifteen at once. */
export const WRECK_RULES: WreckRules = { seconds: 30, most: 15 };

/**
 * Unrecalled's rules each step: the engine's, with U-7 swinging its basic attack and going for a machine that's down
 * after each skill, the feel lab's own commands, U-7's charge kept full there, and the machines' alarm, the arena's
 * waves, which machines carry a part (every one in the feel lab) and wrecks of the fallen by `wreckRules` once the
 * machines have moved, before the dead whose fade is over are cleared away.
 */
export function unrecalledStepWith(wreckRules: WreckRules): Step {
  const sendWaves = waves({ [ARENA]: ARENA_WAVES });
  const markCarriers = carriers([LAB]);
  const leaveWrecks = wrecks(wreckRules);
  return (state, input, dt) => {
    const events = beginStep(state, dt);
    updateU7(state, input, dt, events);
    keepLabCharged(state);
    moveEnemies(state, dt, events);
    soundAlarms(state, events);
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
 * The engine's `updateHero`, with U-7's basic attack taking attack presses and walking's place while it swings, U-7
 * going for a machine that's down straight after any command that used a skill, facing the way it walks at once, and
 * going through no doorway while it Links.
 */
function updateU7(state: GameState, input: StepInput, dt: number, events: SimEvent[]): void {
  updateHeroTimers(state, dt, events);
  if (state.transition) return advanceTransition(state, dt, events);
  const steer = input.steer ?? null;
  const { hero } = state;
  rememberSteer(state, steer);
  for (const command of input.commands) {
    if (labCommand(state, command)) continue;
    if (basicAttackCommand(state, command, events)) continue;
    const from = events.length;
    applyCommand(state, command, events);
    goForDownedAfterSkill(state, events.slice(from));
  }
  const footing = updateBasicAttack(state, dt, events);
  if (footing !== 'stand') {
    const { x, y } = hero;
    // A press of attack walking U-7 into reach goes the way it aimed, along the steering, rather than steering letting go.
    steerHero(state, footing === 'closeIn' ? null : steer);
    updateHeroMovement(state, input.held, dt, events);
    if (hero.moving && hero.move === null) faceTheWayMoved(hero, x, y);
  }
  // A Link holds its machine and plays out to the end, so U-7 goes through a doorway it rushed over once it's done.
  if (!linking(state)) enterPortalUnderHero(state, events);
  noticeApproaches(state, events);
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
