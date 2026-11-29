import { updateProjectiles, updateTelegraphs } from './combat';
import { updateCampRespawns, updateEnemies, updateNpcs } from './enemies';
import { applyCommand, updateHeroMovement, updateHeroTimers } from './hero';
import { advanceQuest } from './interaction';
import { updateItems } from './loot';
import { separateBodies } from './separation';
import { placeAt } from './setup';
import { currentLevel, type GameState, type SimEvent, type StepInput } from './state';
import { noticeApproaches } from './approach';
import { reached } from './story-steps';
import { travel } from './travel';

const PORTAL_COOLDOWN_SECONDS = 0.7;
/** A sealed portal says so again only after this long, rather than every step the hero stands on it. */
const SEALED_REMINDER_SECONDS = 1.5;

/**
 * How a game advances by one fixed step, returning what happened: the only thing that changes the game state; drawing,
 * sound and the HUD react to the returned events. A game hands its own to `Game`, or uses `step`.
 */
export type Step = (state: GameState, input: StepInput, dt: number) => SimEvent[];

/**
 * The engine's own step, for a game to use as it is or to build its own from the same systems: the hero, enemies,
 * then the rest of the world.
 */
export const step: Step = (state, input, dt) => {
  const events = beginStep(state, dt);
  updateHero(state, input, dt, events);
  updateEnemies(state, dt, events);
  updateWorld(state, dt, events);
  return events;
};

/** Moves the clock on and remembers where everyone was, for drawing to smooth between steps; the step's events start empty. */
export function beginStep(state: GameState, dt: number): SimEvent[] {
  state.time += dt;
  state.portalCooldown -= dt;
  rememberPositions(state);
  return [];
}

/** The hero's cooldowns, then either the move to another level or the player's commands, walking, portals and approaches. */
export function updateHero(state: GameState, input: StepInput, dt: number, events: SimEvent[]): void {
  updateHeroTimers(state, dt, events);
  if (state.transition) advanceTransition(state, dt, events);
  else {
    for (const command of input.commands) applyCommand(state, command, events);
    updateHeroMovement(state, input.held, dt, events);
    enterPortalUnderHero(state, events);
    noticeApproaches(state, events);
  }
}

/** NPCs, bodies pushing apart, projectiles, marked circles landing, things on the ground, then camps refilling. */
export function updateWorld(state: GameState, dt: number, events: SimEvent[]): void {
  updateNpcs(state);
  separateBodies(state);
  updateProjectiles(state, dt, events);
  updateTelegraphs(state, dt, events);
  updateItems(state, dt, events);
  updateCampRespawns(state, dt);
}

function rememberPositions(state: GameState): void {
  const { hero } = state;
  hero.prevX = hero.x;
  hero.prevY = hero.y;
  const ls = currentLevel(state);
  for (const e of ls.enemies) {
    e.prevX = e.x;
    e.prevY = e.y;
  }
  for (const n of ls.npcs) {
    n.prevX = n.x;
    n.prevY = n.y;
  }
}

/** Takes the hero through the portal they stand on, if it lets them. */
export function enterPortalUnderHero(state: GameState, events: SimEvent[]): void {
  if (state.portalCooldown > 0 || state.hero.dead) return;
  const { level } = currentLevel(state);
  const tx = Math.floor(state.hero.x);
  const ty = Math.floor(state.hero.y);
  const portal = level.portals.find((p) => p.tx === tx && p.ty === ty);
  const doorway = `${level.id}:${tx}:${ty}`;
  if (state.inLockedDoor !== doorway) state.inLockedDoor = null;
  if (!portal) return;
  const destination = state.levels[portal.to];
  if (!destination) return;
  if (portal.lockedUntilStep !== undefined && !reached(state, portal.lockedUntilStep)) {
    if (state.inLockedDoor !== doorway) {
      events.push({ type: 'PortalLocked', to: portal.to, x: portal.tx + 0.5, y: portal.ty + 0.5 });
    }
    state.inLockedDoor = doorway;
    return;
  }
  if (portal.sealed && currentLevel(state).enemies.some((e) => !e.dead)) {
    state.portalCooldown = SEALED_REMINDER_SECONDS;
    events.push({ type: 'PortalSealed', x: portal.tx + 0.5, y: portal.ty + 0.5 });
    return;
  }
  const back = destination.level.portals.find((p) => p.to === level.id);
  const arrival = back
    ? { x: back.tx + 0.5 + back.stepOut.x, y: back.ty + 0.5 + back.stepOut.y }
    : destination.level.start;
  travel(state, portal.to, arrival.x, arrival.y, events);
}

/** Moves the hero on through the fade to another level, arriving once it's over. */
export function advanceTransition(state: GameState, dt: number, events: SimEvent[]): void {
  const t = state.transition!;
  t.remaining -= dt;
  if (t.remaining > 0) return;
  state.levelId = t.to;
  const { hero } = state;
  placeAt(hero, t.x, t.y);
  hero.path = null;
  hero.targetId = null;
  hero.interact = null;
  hero.move = null;
  hero.moving = false;
  state.projectiles.length = 0;
  state.telegraphs.length = 0;
  state.portalCooldown = PORTAL_COOLDOWN_SECONDS;
  state.transition = null;
  events.push({ type: 'EnteredLevel', levelId: t.to });
  advanceQuest(state, { type: 'enter', levelId: t.to }, events);
}
