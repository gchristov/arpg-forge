import { dist, lerp } from '../../../../engine/core/math';
import { range } from '../../../../engine/core/rng';
import { isBlocked } from '../../../../engine/world/collision';
import { hasLineOfSight } from '../../../../engine/world/line-of-sight';
import { planRoute } from '../../../../engine/world/pathfinding';
import type { EnemyTurn } from '../enemy-brain';
import { followPath, steerTowards } from '../walking';
import type { MoveType } from './move';
import { MOVES } from './names';
import { endRun, STRIKE_MOVE } from './strike';

const WANDER_RADIUS = 2.5;
const WANDER_SPEED_SHARE = 0.35;
const RETURN_REPATH_SECONDS = 1.5;
const CHASE_REPATH_SECONDS = 0.6;
/** Ranged enemies back away when their foe is closer than this. */
const KITE_DISTANCE = 1.5;
const KITE_SPEED_SHARE = 0.2;
/** How quickly an enemy in reach of its foe turns to it: the share of the way each step. */
const FACE_FOE = 0.3;
/**
 * An ally with nothing to fight walks back to the hero once it's more than `far` tiles off, until it's within `near`,
 * so it keeps a little behind them.
 */
const FOLLOW = { near: 1.5, far: 3 };
/** What an ally keeps in its memory while it walks back to the hero: 1 on its way, 0 once near enough. */
const FOLLOWING = 'following';

const still = (name: string): MoveType => ({ start: () => ({ name, clip: null, length: 0 }), run: () => {} });

/**
 * Stands in reach of its foe, facing it, backing away if it shoots and its foe is close: while its next blow isn't due
 * (`wait`), or, for a kind whose blow sweeps, until it has come round to face its foe (`turn`).
 */
function faceFoe(turn: EnemyTurn<unknown>): void {
  const { enemy: e, type, foe, distance: d, dt } = turn;
  if (!foe) return;
  const fx = (foe.x - e.x) / (d || 1);
  const fy = (foe.y - e.y) / (d || 1);
  e.facingX = lerp(e.facingX, fx, FACE_FOE);
  e.facingY = lerp(e.facingY, fy, FACE_FOE);
  if (type.ranged && d < KITE_DISTANCE && !turn.rooted) steerTowards(turn.level.level.map, e, e.x - fx, e.y - fy, type.speed * KITE_SPEED_SHARE, dt);
}

/**
 * The moves every brain can pick, by name: standing a moment (`stand`, as a machine comes into the world or a move is
 * broken off), lying dead (`down`), held still by the arena (`held`), stunned, doing nothing (`stunned`), wandering near
 * home, following the hero (an ally), walking home, walking after its foe (`walk`), standing facing its foe (`wait` and
 * `turn`) and striking at it (`strike`, `strike.ts`). All but the strike are open-ended.
 */
export function standardMove(type: string): MoveType | undefined {
  // Built on first use: the strike's module and this one reach each other through combat, so neither is ready as the
  // other loads.
  standard ??= standardMoves();
  return standard[type];
}

let standard: Record<string, MoveType> | null = null;

const standardMoves = (): Record<string, MoveType> => ({
  [MOVES.stand]: still(MOVES.stand),
  [MOVES.down]: still(MOVES.down),
  [MOVES.held]: { start: () => ({ clip: null }), run: () => {} },
  [MOVES.stunned]: {
    start: ({ enemy }) => ({ clip: null, length: enemy.stunnedFor }),
    run: ({ enemy }) => void (enemy.moving = false),
  },
  [MOVES.wander]: { start: () => ({ clip: null }), run: wander },
  [MOVES.follow]: { start: () => ({ clip: null }), run: follow },
  [MOVES.goHome]: { start: () => ({ clip: null }), run: goHome },
  [MOVES.walk]: {
    start: () => ({ clip: null }),
    run(turn) {
      const { state, enemy: e, type, foe } = turn;
      if (e.attackCooldown <= 0) endRun(state, e, type);
      if (!turn.rooted && foe) comeOn(turn, foe, type.speed);
    },
  },
  [MOVES.wait]: { start: () => ({ clip: null }), run: faceFoe },
  [MOVES.turn]: { start: () => ({ clip: null }), run: faceFoe },
  [MOVES.strike]: STRIKE_MOVE,
});

/** Ambles about near home, now and then picking somewhere new. */
function wander(turn: EnemyTurn<unknown>): void {
  const { state, enemy: e, type, dt } = turn;
  const { map } = turn.level.level;
  e.wanderTimer -= dt;
  if (e.wanderTimer <= 0) {
    e.wanderTimer = range(state.rng, 2.5, 6);
    const wx = e.homeX + range(state.rng, -WANDER_RADIUS, WANDER_RADIUS);
    const wy = e.homeY + range(state.rng, -WANDER_RADIUS, WANDER_RADIUS);
    if (!isBlocked(map, wx, wy, e.r) && hasLineOfSight(map, e.x, e.y, wx, wy, e.r)) {
      e.wanderX = wx;
      e.wanderY = wy;
    }
  }
  if (!turn.rooted && dist(e.x, e.y, e.wanderX, e.wanderY) > 0.15) steerTowards(map, e, e.wanderX, e.wanderY, type.speed * WANDER_SPEED_SHARE, dt);
}

/**
 * An ally with nothing to fight keeps near the hero: once more than `FOLLOW.far` off, it walks back, at the hero's
 * pace if that's faster than its own, until it's within `FOLLOW.near`.
 */
function follow(turn: EnemyTurn<unknown>): void {
  const { state, enemy: e, type } = turn;
  const { hero } = state;
  const d = dist(e.x, e.y, hero.x, hero.y);
  if (d <= FOLLOW.near || (e.memory[FOLLOWING] !== 1 && d <= FOLLOW.far)) {
    e.memory[FOLLOWING] = 0;
    e.path = null;
    return;
  }
  e.memory[FOLLOWING] = 1;
  if (!turn.rooted) comeOn(turn, hero, Math.max(type.speed, hero.speed));
}

/**
 * Walks home, paying the hero no heed unless hit; once home, it's idle, noticing the hero afresh. It keeps its damage:
 * running off buys time, not a fresh machine.
 */
function goHome(turn: EnemyTurn<unknown>): void {
  const { enemy: e, type, dt } = turn;
  const { map } = turn.level.level;
  e.repathTimer -= dt;
  if (!e.path || e.repathTimer <= 0) {
    e.path = planRoute(map, e, { x: e.homeX, y: e.homeY });
    e.repathTimer = RETURN_REPATH_SECONDS;
  }
  if ((!turn.rooted && followPath(map, e, type.speed, dt)) || dist(e.x, e.y, e.homeX, e.homeY) < 0.4) {
    e.mode = 'idle';
    e.path = null;
    e.wanderX = e.x;
    e.wanderY = e.y;
  }
}

/** Comes on towards `to` at `speed`: straight while in sight, by a route if not. */
function comeOn(turn: EnemyTurn<unknown>, to: { x: number; y: number }, speed: number): void {
  const { enemy: e, dt } = turn;
  const { map } = turn.level.level;
  if (hasLineOfSight(map, e.x, e.y, to.x, to.y, e.r)) {
    e.path = null;
    steerTowards(map, e, to.x, to.y, speed, dt);
    return;
  }
  e.repathTimer -= dt;
  if (!e.path || e.repathTimer <= 0) {
    e.path = planRoute(map, e, to);
    e.repathTimer = CHASE_REPATH_SECONDS;
  }
  if (e.path) followPath(map, e, speed, dt);
}
