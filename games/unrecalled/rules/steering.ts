import type { Vec2 } from '../../../engine/core/math';
import type { GameState } from './state';
import { firesOnTheMove } from './weapon-attacks';

/**
 * How far ahead of the hero steering aims, in tiles: further than a step's stride, so the walk doesn't stall between
 * steps, and near enough that a turn of the stick turns the hero at once.
 */
const STEER_AHEAD = 0.5;

/**
 * Walks the hero straight the way the player steers (`steer`, a ground direction up to length 1, or null), sliding
 * along walls, and stops it the step steering ends. Steering lets go of any target, unless the weapon in hand fires on
 * the move, and of anything the hero was walking to, but a swing already under way and a running move, such as a dash,
 * finish first.
 */
export function steerHero(state: GameState, steer: Vec2 | null): void {
  const { hero } = state;
  const length = steer ? Math.hypot(steer.x, steer.y) : 0;
  if (length === 0) {
    if (state.steering) {
      hero.path = null;
      hero.moving = false;
    }
    state.steering = false;
    return;
  }
  if (hero.dead || hero.move !== null || hero.swing >= 0) return;
  if (!firesOnTheMove(state)) hero.targetId = null;
  hero.interact = null;
  const x = hero.x + (steer!.x / length) * STEER_AHEAD;
  const y = hero.y + (steer!.y / length) * STEER_AHEAD;
  const ahead = state.steering && hero.path?.length === 1 ? hero.path[0]! : null;
  if (ahead) {
    ahead.x = x;
    ahead.y = y;
  } else hero.path = [{ x, y }];
  state.steering = true;
}
