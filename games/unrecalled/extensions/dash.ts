import type { HeroMove } from '../rules/hero-moves';
import { currentLevel, type Command, type GameState } from '../rules/state';
import { steerTowards } from '../rules/walking';
import { affords, energySettings, refused, spend } from './energy';
import { wears } from './parts';
import { steeredWay, unrecalled } from './unrecalled-state';

/**
 * U-7's dodge, on the thrusters on its back, only while it wears them (`parts.ts`): a burst of `distance` tiles at
 * `speed` tiles a second, the way the player steers it, or the way it's walking, or else the way it faces. Nothing can
 * hurt it for `unharmed` seconds from the start, and it can dash again `cooldown` seconds after it started. It costs
 * a little energy (`energy.ts`), which it can pay even while U-7 is overheated, so it can always get away while it has
 * that much. Nothing interrupts it, and it aims at no machine.
 */
export interface DashSettings {
  distance: number;
  speed: number;
  unharmed: number;
  cooldown: number;
}

/** The move's name, as U-7's rules and the `move` command call it. */
export const DASH_MOVE = 'dash';

/** The signal sent as U-7 dashes, for the look and sound. */
export const DASH_SIGNAL = 'dashed';

/** The command that dashes. */
export const dashCommand = (): Command => ({ type: 'move', name: DASH_MOVE });

/** Whether U-7 can dash at all: it wears its thrusters. */
export const canDash = (state: GameState): boolean => wears(state, 'thrusters');

/** What a dash costs in energy; nothing without energy in U-7's rules. */
const dashCost = (state: GameState): number => energySettings(state)?.dash ?? 0;

const cooledDown = (state: GameState): boolean => state.time >= unrecalled(state).dashReadyAt;

/** Whether U-7's dash is ready: it wears its thrusters, the cooldown is over and it has the energy for it. */
export const dashReady = (state: GameState): boolean => canDash(state) && cooledDown(state) && affords(state, dashCost(state), true);

/** Seconds until U-7 can dash again; 0 when it can. */
export const dashCooldownLeft = (state: GameState): number => Math.max(0, unrecalled(state).dashReadyAt - state.time);

/** Keeps in its memory `toX` and `toY` (where it dashes) and `left` (the seconds it has left). */
export const DASH: HeroMove<DashSettings> = {
  begin({ state, memory, settings, events }) {
    if (canDash(state) && cooledDown(state) && !dashReady(state)) refused(state, DASH_MOVE, events);
    if (!dashReady(state)) return false;
    spend(state, dashCost(state), events, true);
    const { hero } = state;
    const way = dashWay(state);
    memory.toX = hero.x + way.x * settings.distance;
    memory.toY = hero.y + way.y * settings.distance;
    // A step longer than the dash should take, so a wall it slides along doesn't hold it forever.
    memory.left = settings.distance / settings.speed + 1 / 30;
    hero.facingX = way.x;
    hero.facingY = way.y;
    hero.unharmedUntil = Math.max(hero.unharmedUntil, state.time + settings.unharmed);
    unrecalled(state).dashReadyAt = state.time + settings.cooldown;
    events.push({ type: 'Signal', name: DASH_SIGNAL, x: hero.x, y: hero.y });
    return true;
  },

  update({ state, memory, settings, dt }) {
    const { hero } = state;
    memory.left! -= dt;
    const there = steerTowards(currentLevel(state).level.map, hero, memory.toX!, memory.toY!, settings.speed, dt);
    if (!there && memory.left! > 0) return false;
    hero.moving = false;
    return true;
  },
};

/** The way U-7 dashes, as a unit direction: steered, else walking, else facing. */
function dashWay(state: GameState): { x: number; y: number } {
  const { hero } = state;
  const next = hero.path?.[0];
  const way = steeredWay(state) ?? (next ? { x: next.x - hero.x, y: next.y - hero.y } : { x: hero.facingX, y: hero.facingY });
  const length = Math.hypot(way.x, way.y);
  return length === 0 ? { x: hero.facingX, y: hero.facingY } : { x: way.x / length, y: way.y / length };
}
