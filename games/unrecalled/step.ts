import type { Vec2 } from '../../engine/core/math';
import { updateCrowds } from './rules/crowds';
import { moveAllies, moveEnemies, removeFadedEnemies } from './rules/enemies';
import { applyCommand, updateHeroMovement, updateHeroTimers } from './rules/hero';
import { steerHero } from './rules/steering';
import type { GameState, SimEvent, StepInput } from './rules/state';
import { beginStep, updateWorld, type Step } from './rules/step';
import { arenaCommand, arenaSwitch, holdMachines } from './extensions/arena-switches';
import { markCarriers } from './extensions/carriers';
import { basicAttackCommand, swingUnderWay, updateBasicAttack } from './extensions/basic-attack';
import { castingPalmBlast, castPalmBlast, updatePalmBlast } from './extensions/palm-blast';
import { fighting, updateEnergy } from './extensions/energy';
import { linking, overrideNearest } from './extensions/link';
import { updateAllies } from './extensions/allies';
import { choosePart, PART_SLOTS, updateParts, type PartRules } from './extensions/parts';
import { unrecalled } from './extensions/unrecalled-state';
import { salvageOnPress, updateWrecks } from './extensions/wrecks';

/**
 * A part is picked up within a tile of U-7's edge, about an arm's length, once it has landed (half a second), one left
 * lying is gone after a minute, at most eight lie on the floor, as many as its look draws (`part-effects.ts`), and
 * plating holds 50 when whole.
 */
export const PART_RULES: PartRules = { slots: PART_SLOTS, reach: 1, settleSeconds: 0.5, seconds: 60, most: 8, plating: 50 };

/**
 * Unrecalled's rules each step: the rules' own, with U-7 swinging its basic attack and the arena's switches and
 * buttons; the palm blast's bolts flying on and bursting; the machines fighting, or standing where they are while
 * they don't fight back; U-7's allies fighting for it, and lost if it goes down; crowds wiped out coming back; the fallen lying as wrecks, crumbling and salvaged; then which
 * machines carry a part, the fallen dropping theirs, and the parts on the floor by `partRules`, before the dead whose
 * fade is over are cleared away.
 */
export function unrecalledStepWith(partRules: PartRules): Step {
  return (state, input, dt) => {
    const events = beginStep(state, dt);
    updateU7(state, partRules, input, dt, events);
    updatePalmBlast(state, dt, events);
    if (arenaSwitch(state, 'machinesFight')) moveEnemies(state, dt, events);
    else holdMachines(state, dt, events);
    moveAllies(state, dt, events);
    updateAllies(state, events);
    updateCrowds(state, dt, events);
    updateWrecks(state, events);
    markCarriers(state, events);
    updateParts(state, partRules, events);
    removeFadedEnemies(state);
    updateWorld(state, dt, events);
    return events;
  };
}

export const unrecalledStep = unrecalledStepWith(PART_RULES);

/**
 * The rules' `updateHero`, with U-7's energy cooling, the arena's commands, the choice of a part offered, the palm blast
 * cast, a wreck overridden, a press of attack salvaging a wreck while U-7 salvages that way, U-7 standing while it swings its basic attack or casts the palm blast, its swings (but the spent jab), casts and
 * Links counting as fighting for its energy, and U-7 facing the way it walks at once.
 */
function updateU7(state: GameState, partRules: PartRules, input: StepInput, dt: number, events: SimEvent[]): void {
  updateHeroTimers(state, dt, events);
  updateEnergy(state, dt, events);
  const steer = input.steer ?? null;
  const { hero } = state;
  rememberSteer(state, steer);
  for (const command of input.commands) {
    if (arenaCommand(state, command, events)) continue;
    if (command.type === 'choosePart') {
      choosePart(state, partRules, command.swap, events);
      continue;
    }
    if (command.type === 'palmBlast') {
      castPalmBlast(state, events);
      continue;
    }
    if (command.type === 'override') {
      overrideNearest(state, events);
      continue;
    }
    if (command.type === 'attackNearest' && salvageOnPress(state, events)) continue;
    if (basicAttackCommand(state, command, events)) continue;
    applyCommand(state, command, events);
  }
  const footing = updateBasicAttack(state, dt, events, steer !== null || input.held !== null);
  const swing = swingUnderWay(state);
  if ((swing && !swing.hit.spent) || castingPalmBlast(state) || linking(state)) fighting(state);
  if (footing !== 'stand' && !castingPalmBlast(state)) {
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
