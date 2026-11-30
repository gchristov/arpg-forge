import { dist, lerp } from '../../../engine/core/math';
import { int, range } from '../../../engine/core/rng';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { planRoute } from '../../../engine/world/pathfinding';
import { fightWithAbilities } from './abilities';
import type { EnemyType } from './content';
import { hurtHero } from './combat';
import { slide } from './knockback';
import type { Enemy, GameState, LevelState, SimEvent } from './state';
import { followPath, steerTowards } from './walking';

const WANDER_RADIUS = 2.5;
const WANDER_SPEED_SHARE = 0.35;
/** Chasers give up beyond this multiple of their aggro range. */
const GIVE_UP_AGGRO_MULTIPLE = 2.4;
/** Non-boss enemies give up when lured this far from home. */
const LEASH = 16;
/** Returning enemies heal this share of their health a second, and chase again if they see the hero this close. */
const RETURN_HEAL_SHARE = 0.25;
const RETURN_REAGGRO_SHARE = 0.7;
const RETURN_REPATH_SECONDS = 1.5;
const CHASE_REPATH_SECONDS = 0.6;
/** Ranged enemies back away when the hero is closer than this. */
const KITE_DISTANCE = 2.4;
const KITE_SPEED_SHARE = 0.8;
/** A melee strike still lands if the hero moved this little out of range during the wind-up. */
const MELEE_GRACE = 0.35;
const SHOT_SPEED = 8;
const SHOT_LIFETIME = 1.2;
const SHOT_OFFSET = 0.3;
const SWING_SECONDS = 0.22;
const COOLDOWN_VARIATION = 0.15;

/** What the brain works with each step it runs one living enemy. */
interface EnemyTurn {
  state: GameState;
  level: LevelState;
  enemy: Enemy;
  type: EnemyType;
  dt: number;
  events: SimEvent[];
  /** How far the enemy is from the hero, once `sense` has run. */
  distance: number;
  /** Whether the enemy can see the hero, close enough to notice them, once `sense` has run. */
  sees: boolean;
}

/**
 * Runs one living enemy for a step: stunned, it does nothing; idle, it wanders near home until it sees the hero;
 * chasing, it comes for the hero and attacks, with its abilities, until it gives up; then it goes home and heals.
 */
export function runEnemy(state: GameState, level: LevelState, enemy: Enemy, type: EnemyType, dt: number, events: SimEvent[]): void {
  const turn: EnemyTurn = { state, level, enemy, type, dt, events, distance: 0, sees: false };
  if (!keepTime(turn)) return;
  sense(turn);
  if (enemy.mode === 'idle') return notice(turn);
  if (enemy.mode === 'return') return goHome(turn);
  fight(turn);
}

/**
 * Its cooldown, any knock-back slide and swing run on; a stunned enemy stays put and does nothing else. Whether it
 * can act this step.
 */
function keepTime({ enemy: e, level, dt }: EnemyTurn): boolean {
  e.attackCooldown -= dt;
  slide(level.level.map, e, dt);
  if (e.swing >= 0) {
    e.swing += dt / SWING_SECONDS;
    if (e.swing >= 1) e.swing = -1;
  }
  if (e.stunnedFor > 0) {
    e.stunnedFor = Math.max(0, e.stunnedFor - dt);
    e.windUp = -1;
    e.moving = false;
    return false;
  }
  return true;
}

/** Works out how far the hero is and whether it sees them; it stops moving for now. */
function sense(turn: EnemyTurn): void {
  const { state, enemy: e, type } = turn;
  const { hero } = state;
  turn.distance = dist(e.x, e.y, hero.x, hero.y);
  turn.sees = !hero.dead && turn.distance < type.aggro && hasLineOfSight(turn.level.level.map, e.x, e.y, hero.x, hero.y);
  e.moving = false;
}

/** Idle: comes for the hero once it sees them, saying so, and wanders near home until then. */
function notice(turn: EnemyTurn): void {
  const { enemy: e, type, events } = turn;
  if (turn.sees) {
    e.mode = 'chase';
    events.push({ type: 'EnemyAlerted', enemyId: e.id, boss: Boolean(type.boss) });
    return;
  }
  wander(turn);
}

/** Ambles about near home, now and then picking somewhere new. */
function wander(turn: EnemyTurn): void {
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
  if (dist(e.x, e.y, e.wanderX, e.wanderY) > 0.15) steerTowards(map, e, e.wanderX, e.wanderY, type.speed * WANDER_SPEED_SHARE, dt);
}

/** Walks home, healing on the way, and chases again if it sees the hero close; idle once home. */
function goHome(turn: EnemyTurn): void {
  const { enemy: e, type, dt } = turn;
  const { map } = turn.level.level;
  e.hp = Math.min(e.maxHp, e.hp + e.maxHp * RETURN_HEAL_SHARE * dt);
  if (turn.sees && turn.distance < type.aggro * RETURN_REAGGRO_SHARE) {
    e.mode = 'chase';
    return;
  }
  e.repathTimer -= dt;
  if (!e.path || e.repathTimer <= 0) {
    e.path = planRoute(map, e, { x: e.homeX, y: e.homeY });
    e.repathTimer = RETURN_REPATH_SECONDS;
  }
  if (followPath(map, e, type.speed, dt) || dist(e.x, e.y, e.homeX, e.homeY) < 0.4) {
    e.mode = 'idle';
    e.path = null;
    e.wanderX = e.x;
    e.wanderY = e.y;
  }
}

/**
 * Chasing: gives up if the hero is gone or too far, or it's lured too far from home; otherwise its abilities act, and
 * it winds up and attacks in range, backing off if it shoots, or comes on, straight while in sight, by a route if not.
 */
function fight(turn: EnemyTurn): void {
  const { state, level, enemy: e, type, dt, events, distance: d } = turn;
  const { hero } = state;
  const { map } = level.level;
  const leashed = !type.boss && dist(e.x, e.y, e.homeX, e.homeY) > LEASH;
  if (hero.dead || d > type.aggro * GIVE_UP_AGGRO_MULTIPLE || leashed) {
    e.mode = 'return';
    e.path = null;
    events.push({ type: 'EnemyGaveUp', enemyId: e.id, boss: Boolean(type.boss) });
    return;
  }
  const fx = (hero.x - e.x) / (d || 1);
  const fy = (hero.y - e.y) / (d || 1);
  fightWithAbilities(state, level, e, type, d, turn.sees, dt, events);

  if (e.windUp >= 0) {
    e.facingX = lerp(e.facingX, fx, 0.2);
    e.facingY = lerp(e.facingY, fy, 0.2);
    e.windUp += dt / type.windUp;
    e.swing = -1;
    if (e.windUp >= 1) attack(state, e, type, fx, fy, events);
    return;
  }
  const inRange = d <= type.range + hero.r + e.r && (!type.ranged || turn.sees);
  if (inRange) {
    e.facingX = lerp(e.facingX, fx, 0.3);
    e.facingY = lerp(e.facingY, fy, 0.3);
    if (type.ranged && d < KITE_DISTANCE) steerTowards(map, e, e.x - fx, e.y - fy, type.speed * KITE_SPEED_SHARE, dt);
    if (e.attackCooldown <= 0) e.windUp = 0;
    return;
  }
  if (hasLineOfSight(map, e.x, e.y, hero.x, hero.y, e.r)) {
    e.path = null;
    steerTowards(map, e, hero.x, hero.y, type.speed, dt);
  } else {
    e.repathTimer -= dt;
    if (!e.path || e.repathTimer <= 0) {
      e.path = planRoute(map, e, hero);
      e.repathTimer = CHASE_REPATH_SECONDS;
    }
    if (e.path) followPath(map, e, type.speed, dt);
  }
}

function attack(state: GameState, e: Enemy, type: EnemyType, fx: number, fy: number, events: SimEvent[]): void {
  const { hero } = state;
  e.windUp = -1;
  e.attackCooldown = type.cooldown * range(state.rng, 1 - COOLDOWN_VARIATION, 1 + COOLDOWN_VARIATION);
  if (type.ranged) {
    const x = e.x + fx * SHOT_OFFSET;
    const y = e.y + fy * SHOT_OFFSET;
    state.projectiles.push({
      kind: 'shot', slot: -1, x, y, prevX: x, prevY: y, vx: fx * SHOT_SPEED, vy: fy * SHOT_SPEED, life: SHOT_LIFETIME,
      damage: int(state.rng, type.damage[0], type.damage[1]),
    });
    events.push({ type: 'ShotFired', enemyId: e.id });
    e.swing = 0.5;
    return;
  }
  e.swing = 0.4;
  events.push({ type: 'Swung', actorId: e.id });
  if (dist(e.x, e.y, hero.x, hero.y) <= type.range + hero.r + e.r + MELEE_GRACE) {
    hurtHero(state, int(state.rng, type.damage[0], type.damage[1]), events);
  }
}
