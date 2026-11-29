import { dist, lerp } from '../../../engine/core/math';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { planRoute } from '../../../engine/world/pathfinding';
import { currentLevel, type Enemy, type GameState } from './state';
import { meleeOf } from './weapons';
import { followPath, steerTowards } from './walking';

/** While chasing a target out of sight, the route is re-planned this often. */
const CHASE_REPATH_SECONDS = 0.3;

/** Whether the hero is close enough to `target` to stop and fight it, by the weapon in hand's `engageRange`. */
export function inEngageRange(state: GameState, target: Enemy): boolean {
  const { hero } = state;
  return dist(hero.x, hero.y, target.x, target.y) <= meleeOf(state).engageRange + target.r;
}

/** The hero stops where they are and turns towards `target`. */
export function standFacing(state: GameState, target: Enemy): void {
  const { hero } = state;
  const d = dist(hero.x, hero.y, target.x, target.y);
  hero.path = null;
  hero.moving = false;
  hero.facingX = lerp(hero.facingX, (target.x - hero.x) / d, 0.4);
  hero.facingY = lerp(hero.facingY, (target.y - hero.y) / d, 0.4);
}

/** The hero closes in on `target` for one step at `speed`: straight at it while in sight, along a route if not. */
export function closeIn(state: GameState, target: Enemy, speed: number, dt: number): void {
  const { hero } = state;
  const { map } = currentLevel(state).level;
  if (hasLineOfSight(map, hero.x, hero.y, target.x, target.y, hero.r)) {
    hero.path = null;
    steerTowards(map, hero, target.x, target.y, speed, dt);
  } else {
    hero.repathTimer -= dt;
    if (!hero.path || hero.repathTimer <= 0) {
      hero.path = planRoute(map, hero, target);
      hero.repathTimer = CHASE_REPATH_SECONDS;
    }
    followPath(map, hero, speed, dt);
  }
}
