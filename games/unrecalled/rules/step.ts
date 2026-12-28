import { updateProjectiles } from './combat';
import { updateCrowds } from './crowds';
import { updateEnemies } from './enemies';
import { applyCommand, updateHeroMovement, updateHeroTimers } from './hero';
import { updateItems } from './loot';
import { separateBodies } from './separation';
import { steerHero } from './steering';
import { currentLevel, type Actor, type GameState, type SimEvent, type StepInput } from './state';

/**
 * How a game advances by one fixed step, returning what happened: the only thing that changes the game state; drawing,
 * sound and the HUD react to the returned events. A game hands its own to `Game`, or uses `step`.
 */
export type Step = (state: GameState, input: StepInput, dt: number) => SimEvent[];

/**
 * The rules' own step, for a game to use as it is or to build its own from the same systems: the hero, enemies, the
 * crowds that come back, then the rest of the world.
 */
export const step: Step = (state, input, dt) => {
  const events = beginStep(state, dt);
  updateHero(state, input, dt, events);
  updateEnemies(state, dt, events);
  updateCrowds(state, dt, events);
  updateWorld(state, dt, events);
  return events;
};

/** Moves the clock on and remembers where everyone was, for drawing to smooth between steps; the step's events start empty. */
export function beginStep(state: GameState, dt: number): SimEvent[] {
  state.time += dt;
  rememberPositions(state);
  return [];
}

/** The hero's cooldowns, then the player's commands, steering and walking. */
export function updateHero(state: GameState, input: StepInput, dt: number, events: SimEvent[]): void {
  updateHeroTimers(state, dt, events);
  for (const command of input.commands) applyCommand(state, command, events);
  steerHero(state, input.steer ?? null);
  updateHeroMovement(state, input.held, dt, events);
}

/** Bodies pushing apart, projectiles, then things on the ground. */
export function updateWorld(state: GameState, dt: number, events: SimEvent[]): void {
  separateBodies(state);
  updateProjectiles(state, dt, events);
  updateItems(state, dt, events);
}

function rememberPositions(state: GameState): void {
  const { hero } = state;
  hero.prevX = hero.x;
  hero.prevY = hero.y;
  const ls = currentLevel(state);
  for (const e of ls.enemies) rememberPosition(e);
  for (const a of ls.allies) rememberPosition(a);
}

function rememberPosition(actor: Actor): void {
  actor.prevX = actor.x;
  actor.prevY = actor.y;
}
