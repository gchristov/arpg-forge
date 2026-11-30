import { dist } from '../../../engine/core/math';
import { findEnemy, nearestEnemy } from '../rules/combat';
import type { HeroMove } from '../rules/hero-moves';
import { currentLevel, type Command, type GameState } from '../rules/state';
import { steerTowards } from '../rules/walking';

/**
 * A dash on U-7's thrusters, for `cost` charge: it rushes at `speed` times its speed at the nearest machine standing
 * within `range` tiles and in sight, until within `reach` of it, and goes for it; with none, it rushes `distance` tiles
 * the way it faces. It lasts at most `seconds`, nothing interrupts it, and hits still hurt.
 */
export interface DashSettings {
  cost: number;
  range: number;
  distance: number;
  speed: number;
  reach: number;
  seconds: number;
}

/** The move's name, as U-7's rules, its parts and the `move` command call it. */
export const DASH_MOVE = 'dash';

/** The signal sent as U-7 dashes, for the look and sound. */
export const DASH_SIGNAL = 'dashed';

/** The command that dashes. */
export const dashCommand = (): Command => ({ type: 'move', name: DASH_MOVE });

/**
 * Keeps in its memory `machine` (the id of the machine it dashes at, or -1), `toX` and `toY` (where it dashes with no
 * machine) and `left` (the seconds it has left).
 */
export const DASH: HeroMove<DashSettings> = {
  begin({ state, memory, settings, events }) {
    const { hero } = state;
    if (hero.resource < settings.cost) {
      events.push({ type: 'Refused', reason: 'noResource', x: hero.x, y: hero.y });
      return false;
    }
    hero.resource -= settings.cost;
    const machine = nearestEnemy(state, settings.range);
    const facing = Math.hypot(hero.facingX, hero.facingY) || 1;
    memory.machine = machine?.id ?? -1;
    memory.toX = hero.x + (hero.facingX / facing) * settings.distance;
    memory.toY = hero.y + (hero.facingY / facing) * settings.distance;
    memory.left = settings.seconds;
    events.push({ type: 'Signal', name: DASH_SIGNAL, x: hero.x, y: hero.y });
    return true;
  },

  update({ state, memory, settings, dt }) {
    const { hero } = state;
    const machine = findEnemy(state, memory.machine! >= 0 ? memory.machine! : null);
    memory.left! -= dt;
    const there = machine
      ? dist(hero.x, hero.y, machine.x, machine.y) - hero.r - machine.r <= settings.reach
      : steerTowards(currentLevel(state).level.map, hero, memory.toX!, memory.toY!, hero.speed * settings.speed, dt);
    if (machine && !there) steerTowards(currentLevel(state).level.map, hero, machine.x, machine.y, hero.speed * settings.speed, dt);
    if (!there && memory.left! > 0) return false;
    hero.moving = false;
    if (machine) goFor(state, machine.id);
    return true;
  },
};

function goFor(state: GameState, enemyId: number): void {
  const { hero } = state;
  hero.targetId = enemyId;
  hero.path = null;
  hero.repathTimer = 0;
}
