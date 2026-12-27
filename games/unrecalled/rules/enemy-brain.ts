import { dist, lerp } from '../../../engine/core/math';
import { int, range } from '../../../engine/core/rng';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { planRoute } from '../../../engine/world/pathfinding';
import { fightWithAbilities, type AbilityContext } from './abilities';
import type { EnemyType, GameContent, LeashRules } from './content';
import { hurtHero } from './combat';
import { enemyDamage } from './enemy-strength';
import { slide } from './knockback';
import type { Enemy, GameState, LevelState, SimEvent } from './state';
import { followPath, steerTowards } from './walking';

const WANDER_RADIUS = 2.5;
const WANDER_SPEED_SHARE = 0.35;
/** How far enemies chase when a game doesn't say: until lured 16 tiles from home, or the hero is that far from it. */
export const DEFAULT_LEASH: LeashRules = { distance: 16, graceSeconds: 0 };
/** Returning enemies heal this share of their health a second. */
const RETURN_HEAL_SHARE = 0.25;
const RETURN_REPATH_SECONDS = 1.5;
const CHASE_REPATH_SECONDS = 0.6;
/** Ranged enemies back away when the hero is closer than this. */
const KITE_DISTANCE = 1.5;
const KITE_SPEED_SHARE = 0.2;
/** A melee strike still lands if the hero moved this little out of range during the wind-up. */
const MELEE_GRACE = 0.35;
const SHOT_SPEED = 8;
const SHOT_LIFETIME = 1.2;
const SHOT_OFFSET = 0.3;
const SWING_SECONDS = 0.22;
const COOLDOWN_VARIATION = 0.15;

/** What a brain gets each step it runs one living enemy. */
export interface EnemyTurn<Settings> {
  state: GameState;
  level: LevelState;
  enemy: Enemy;
  type: EnemyType;
  dt: number;
  events: SimEvent[];
  /** This enemy kind's settings for its brain, from its `brain`. */
  settings: Settings;
  /** What the brain and the enemy's abilities keep on this one enemy between steps. */
  memory: Record<string, number>;
  /** How far the enemy is from the hero, once `sense` has run. */
  distance: number;
  /** Whether the enemy can see the hero, close enough to notice them, once `sense` has run. */
  sees: boolean;
  /** Whether it can't move of its own accord this step, though it still turns, attacks and can be knocked back. */
  rooted: boolean;
}

/**
 * What runs one kind of enemy each step it's alive, as a game writes it: deciding what it does, built from the blocks
 * below. A kind without one of its own runs `STANDARD_BRAIN`. A game that wants one defines it in its extensions,
 * hands it over in its content's `brains` and names it, with its settings, in the kind's `brain`.
 */
export interface EnemyBrain<Settings = never> {
  update(turn: EnemyTurn<Settings>): void;
  /** Each time the enemy is hurt, before its abilities hear of it. */
  hurt?(hit: AbilityContext<Settings>): void;
  /** The kinds of enemy it can bring into the world, so content checks know they appear. */
  bringsIn?(settings: Settings): string[];
  /** Mistakes in an enemy kind's settings for it, for the content checks. */
  check?(settings: Settings, content: GameContent): string[];
}

/**
 * The engine's own brain: stunned, it does nothing; idle, it wanders near home until it sees the hero; chasing, it
 * comes for the hero and attacks, with its abilities, until it gives up; then it goes home, paying the hero no heed,
 * and heals.
 */
export const STANDARD_BRAIN: EnemyBrain<unknown> = {
  update(turn) {
    if (!keepTime(turn)) return;
    sense(turn);
    const { enemy, state } = turn;
    if (enemy.mode === 'idle' && enemy.hunting && !state.hero.dead) enemy.mode = 'chase';
    if (enemy.mode === 'idle') return notice(turn);
    if (enemy.mode === 'return') return goHome(turn);
    fight(turn);
  },
};

/** The kind's brain and its settings: its own, or the standard one. */
export function brainOf(state: GameState, type: EnemyType): { brain: EnemyBrain<unknown>; settings: unknown } {
  const [name, settings] = Object.entries(type.brain ?? {})[0] ?? [];
  const own = name === undefined ? undefined : state.behaviours.brains[name];
  return own ? { brain: own, settings } : { brain: STANDARD_BRAIN, settings: undefined };
}

/**
 * Its cooldown, any knock-back slide and swing run on; a stunned enemy stays put and does nothing else. Whether it
 * can act this step.
 */
export function keepTime({ enemy: e, level, dt }: EnemyTurn<unknown>): boolean {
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

/** Works out how far the hero is, whether it sees them, and whether it's held where it is; it stops moving for now. */
export function sense(turn: EnemyTurn<unknown>): void {
  const { state, enemy: e, type, dt } = turn;
  const { hero } = state;
  turn.rooted = e.rootedFor > 0;
  e.rootedFor = Math.max(0, e.rootedFor - dt);
  turn.distance = dist(e.x, e.y, hero.x, hero.y);
  turn.sees = !hero.dead && turn.distance < type.aggro && hasLineOfSight(turn.level.level.map, e.x, e.y, hero.x, hero.y);
  e.moving = false;
}

/** Idle: comes for the hero once it sees them, saying so, and wanders near home until then. */
export function notice(turn: EnemyTurn<unknown>): void {
  const { enemy: e, events } = turn;
  if (turn.sees) {
    e.mode = 'chase';
    events.push({ type: 'EnemyAlerted', enemyId: e.id });
    return;
  }
  wander(turn);
}

/** Ambles about near home, now and then picking somewhere new. */
export function wander(turn: EnemyTurn<unknown>): void {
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
 * Walks home, healing on the way, paying the hero no heed unless hit; once home, it's whole again and idle, noticing the
 * hero afresh.
 */
export function goHome(turn: EnemyTurn<unknown>): void {
  const { enemy: e, type, dt } = turn;
  const { map } = turn.level.level;
  e.hp = Math.min(e.maxHp, e.hp + e.maxHp * RETURN_HEAL_SHARE * dt);
  e.repathTimer -= dt;
  if (!e.path || e.repathTimer <= 0) {
    e.path = planRoute(map, e, { x: e.homeX, y: e.homeY });
    e.repathTimer = RETURN_REPATH_SECONDS;
  }
  if ((!turn.rooted && followPath(map, e, type.speed, dt)) || dist(e.x, e.y, e.homeX, e.homeY) < 0.4) {
    e.mode = 'idle';
    e.hp = e.maxHp;
    e.path = null;
    e.wanderX = e.x;
    e.wanderY = e.y;
  }
}

/**
 * Chasing: gives up if the hero is gone, or has been past its leash for the leash's grace (`strayed`); otherwise its
 * abilities act, and it winds up and attacks in range, backing off if it shoots, or comes on, straight while in sight,
 * by a route if not.
 */
export function fight(turn: EnemyTurn<unknown>): void {
  const { state, level, enemy: e, type, dt, events, distance: d } = turn;
  const { hero } = state;
  const { map } = level.level;
  e.strayedFor = !e.hunting && strayed(turn) ? e.strayedFor + dt : 0;
  if (hero.dead || (e.strayedFor > 0 && e.strayedFor >= state.rules.leash.graceSeconds)) {
    e.mode = 'return';
    e.path = null;
    e.windUp = -1;
    e.strayedFor = 0;
    events.push({ type: 'EnemyGaveUp', enemyId: e.id });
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
    if (type.ranged && d < KITE_DISTANCE && !turn.rooted) steerTowards(map, e, e.x - fx, e.y - fy, type.speed * KITE_SPEED_SHARE, dt);
    if (e.attackCooldown <= 0) e.windUp = 0;
    return;
  }
  if (turn.rooted) return;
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

/** Whether a chase has gone past its leash: the hero more than the leash's distance from the enemy's home, or the enemy itself lured that far. */
function strayed({ state, enemy: e }: EnemyTurn<unknown>): boolean {
  const { hero, rules } = state;
  const reach = rules.leash.distance;
  return dist(hero.x, hero.y, e.homeX, e.homeY) > reach || dist(e.x, e.y, e.homeX, e.homeY) > reach;
}

function attack(state: GameState, e: Enemy, type: EnemyType, fx: number, fy: number, events: SimEvent[]): void {
  const { hero } = state;
  e.windUp = -1;
  e.attackCooldown = type.cooldown * range(state.rng, 1 - COOLDOWN_VARIATION, 1 + COOLDOWN_VARIATION);
  if (type.ranged) {
    const x = e.x + fx * SHOT_OFFSET;
    const y = e.y + fy * SHOT_OFFSET;
    state.projectiles.push({
      kind: 'shot', x, y, prevX: x, prevY: y, vx: fx * SHOT_SPEED, vy: fy * SHOT_SPEED, life: SHOT_LIFETIME,
      damage: enemyDamage(state, e, int(state.rng, type.damage[0], type.damage[1])),
    });
    events.push({ type: 'ShotFired', enemyId: e.id });
    e.swing = 0.5;
    return;
  }
  e.swing = 0.4;
  events.push({ type: 'Swung', actorId: e.id });
  if (dist(e.x, e.y, hero.x, hero.y) <= type.range + hero.r + e.r + MELEE_GRACE) {
    hurtHero(state, enemyDamage(state, e, int(state.rng, type.damage[0], type.damage[1])), events);
  }
}
