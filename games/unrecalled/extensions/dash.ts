import type { HeroMove } from '../rules/hero-moves';
import { currentLevel, type Command } from '../rules/state';
import { steerTowards } from '../rules/walking';

/**
 * A dash on U-7's thrusters, for `cost` charge: an evade, rushing `distance` tiles at `speed` times its speed the way it
 * faces, which is the way it walks when it's moving. It lasts at most `seconds`, nothing interrupts it, hits still hurt,
 * and it aims at no machine.
 */
export interface DashSettings {
  cost: number;
  distance: number;
  speed: number;
  seconds: number;
}

/** The move's name, as U-7's rules, its parts and the `move` command call it. */
export const DASH_MOVE = 'dash';

/** The signal sent as U-7 dashes, for the look and sound. */
export const DASH_SIGNAL = 'dashed';

/** The command that dashes. */
export const dashCommand = (): Command => ({ type: 'move', name: DASH_MOVE });

/** Keeps in its memory `toX` and `toY` (where it dashes) and `left` (the seconds it has left). */
export const DASH: HeroMove<DashSettings> = {
  begin({ state, memory, settings, events }) {
    const { hero } = state;
    if (hero.resource < settings.cost) {
      events.push({ type: 'Refused', reason: 'noResource', x: hero.x, y: hero.y });
      return false;
    }
    hero.resource -= settings.cost;
    const facing = Math.hypot(hero.facingX, hero.facingY) || 1;
    memory.toX = hero.x + (hero.facingX / facing) * settings.distance;
    memory.toY = hero.y + (hero.facingY / facing) * settings.distance;
    memory.left = settings.seconds;
    events.push({ type: 'Signal', name: DASH_SIGNAL, x: hero.x, y: hero.y });
    return true;
  },

  update({ state, memory, settings, dt }) {
    const { hero } = state;
    memory.left! -= dt;
    const there = steerTowards(currentLevel(state).level.map, hero, memory.toX!, memory.toY!, hero.speed * settings.speed, dt);
    if (!there && memory.left! > 0) return false;
    hero.moving = false;
    return true;
  },
};
