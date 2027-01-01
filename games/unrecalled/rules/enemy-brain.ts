import { dist, lerp } from '../../../engine/core/math';
import { int, range } from '../../../engine/core/rng';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { planRoute } from '../../../engine/world/pathfinding';
import { fightWithAbilities, type AbilityContext } from './abilities';
import type { EnemyType, GameContent, LeashRules } from './content';
import { damageEnemy, hurtAlly, hurtHero } from './combat';
import { enemyDamage } from './enemy-strength';
import { slide } from './knockback';
import type { Enemy, GameState, Hero, LevelState, SimEvent } from './state';
import { followPath, steerTowards } from './walking';

const WANDER_RADIUS = 2.5;
const WANDER_SPEED_SHARE = 0.35;
/** How far enemies chase when a game doesn't say: until lured 16 tiles from home, or the hero is that far from it. */
export const DEFAULT_LEASH: LeashRules = { distance: 16, graceSeconds: 0 };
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
/**
 * An ally with nothing to fight walks back to the hero once it's more than `far` tiles off, until it's within `near`,
 * so it keeps a little behind them.
 */
const FOLLOW = { near: 1.5, far: 3 };
/** What an ally keeps in its memory while it walks back to the hero: 1 on its way, 0 once near enough. */
const FOLLOWING = 'following';
/** Seconds of a blow's follow-through an enemy still has to stand through (`EnemyType.followThrough`), in its memory. */
const FOLLOWING_THROUGH = 'followingThrough';

/** Whether an enemy is still following through its last blow, doing nothing else until it has. */
export const followingThrough = (e: Enemy): boolean => (e.memory[FOLLOWING_THROUGH] ?? 0) > 0;

/** What an enemy whose blows come in runs (`EnemyType.combo`) keeps in its memory: how many of the run have landed. */
const COMBO_BLOWS = 'comboBlows';

/**
 * Who an enemy fights: the hero or one of its allies; and who one of the hero's allies fights: one of the hero's
 * enemies.
 */
export type Foe = Hero | Enemy;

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
  /**
   * Who it fights, once `sense` has run: for an enemy, the nearest of the hero and its allies standing; for an ally,
   * the nearest enemy standing that it sees within its notice; null for none.
   */
  foe: Foe | null;
  /** How far the enemy is from its foe, once `sense` has run; infinitely far with none. */
  distance: number;
  /** Whether the enemy can see its foe, close enough to notice them, once `sense` has run. */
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
 * The standard brain: stunned, it does nothing; idle, it wanders near home until it sees the hero or an ally of theirs;
 * chasing, it comes for the nearest of them and attacks, with its abilities, until it gives up; then it goes home,
 * paying them no heed, and heals. On the hero's side it fights the nearest enemy it sees and otherwise follows the
 * hero, never giving up or going home.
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

/**
 * Works out who it fights (`foe`), how far they are, whether it sees them, and whether it's held where it is; it stops
 * moving for now.
 */
export function sense(turn: EnemyTurn<unknown>): void {
  const { state, level, enemy: e, type, dt } = turn;
  const { map } = level.level;
  turn.rooted = e.rootedFor > 0;
  e.rootedFor = Math.max(0, e.rootedFor - dt);
  const foe = e.ally ? nearestEnemySeen(level, e, type.aggro) : nearestOfHeroSide(state, level, e);
  turn.foe = foe;
  turn.distance = foe ? dist(e.x, e.y, foe.x, foe.y) : Infinity;
  turn.sees = foe !== null && turn.distance < type.aggro && hasLineOfSight(map, e.x, e.y, foe.x, foe.y);
  e.moving = false;
}

/** The nearest of the hero and its allies standing, to an enemy; null once all are down. */
function nearestOfHeroSide(state: GameState, level: LevelState, e: Enemy): Foe | null {
  const { hero } = state;
  let best: Foe | null = hero.dead ? null : hero;
  let bestDistance = best ? dist(e.x, e.y, hero.x, hero.y) : Infinity;
  for (const ally of level.allies) {
    if (ally.dead) continue;
    const d = dist(e.x, e.y, ally.x, ally.y);
    if (d < bestDistance) [best, bestDistance] = [ally, d];
  }
  return best;
}

/** The nearest enemy standing within `range` of an ally and in its sight. */
function nearestEnemySeen(level: LevelState, ally: Enemy, range: number): Enemy | null {
  let best: Enemy | null = null;
  let bestDistance = range;
  for (const e of level.enemies) {
    if (e.dead) continue;
    const d = dist(ally.x, ally.y, e.x, e.y);
    if (d < bestDistance && hasLineOfSight(level.level.map, ally.x, ally.y, e.x, e.y)) [best, bestDistance] = [e, d];
  }
  return best;
}

/**
 * Idle: comes for its foe once it sees them, an enemy saying so, and until then an enemy wanders near home and an ally
 * follows the hero.
 */
export function notice(turn: EnemyTurn<unknown>): void {
  const { enemy: e, events } = turn;
  if (turn.sees) {
    e.mode = 'chase';
    if (!e.ally) events.push({ type: 'EnemyAlerted', enemyId: e.id });
    return;
  }
  if (e.ally) follow(turn);
  else wander(turn);
}

/**
 * An ally with nothing to fight keeps near the hero: once more than `FOLLOW.far` off, it walks back, at the hero's
 * pace if that's faster than its own, until it's within `FOLLOW.near`.
 */
export function follow(turn: EnemyTurn<unknown>): void {
  const { state, enemy: e, type } = turn;
  const { hero } = state;
  e.windUp = -1;
  const d = dist(e.x, e.y, hero.x, hero.y);
  if (d <= FOLLOW.near || (e.memory[FOLLOWING] !== 1 && d <= FOLLOW.far)) {
    e.memory[FOLLOWING] = 0;
    e.path = null;
    return;
  }
  e.memory[FOLLOWING] = 1;
  if (!turn.rooted) comeOn(turn, hero, Math.max(type.speed, hero.speed));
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
 * Walks home, paying the hero no heed unless hit; once home, it's idle, noticing the hero afresh. It keeps its damage:
 * running off buys time, not a fresh machine.
 */
export function goHome(turn: EnemyTurn<unknown>): void {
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

/**
 * Chasing: an enemy gives up if the hero and its allies are all down, or the hero has been past its leash for the
 * leash's grace (`strayed`); an ally with no foe follows the hero instead. Otherwise its abilities act, and it winds up
 * and attacks its foe in range, blow by blow through a run for a kind whose blows come in runs (`EnemyType.combo`),
 * backing off if it shoots, or comes on, straight while in sight, by a route if not.
 */
export function fight(turn: EnemyTurn<unknown>): void {
  const { state, level, enemy: e, type, dt, events, distance: d, foe } = turn;
  const { map } = level.level;
  if (e.ally) {
    if (!foe) return follow(turn);
  } else {
    e.strayedFor = !e.hunting && strayed(turn) ? e.strayedFor + dt : 0;
    if (!foe || (e.strayedFor > 0 && e.strayedFor >= state.rules.leash.graceSeconds)) {
      e.mode = 'return';
      e.path = null;
      e.windUp = -1;
      e.strayedFor = 0;
      events.push({ type: 'EnemyGaveUp', enemyId: e.id });
      return;
    }
  }
  if (followingThrough(e)) {
    e.memory[FOLLOWING_THROUGH] = Math.max(0, e.memory[FOLLOWING_THROUGH]! - dt);
    e.moving = false;
    return;
  }
  const fx = (foe!.x - e.x) / (d || 1);
  const fy = (foe!.y - e.y) / (d || 1);
  fightWithAbilities(state, level, e, type, d, turn.sees, dt, events);

  if (e.windUp >= 0) {
    // A sweeping blow is aimed as its wind-up starts and committed to, so stepping round it escapes it.
    if (type.arc === undefined) {
      e.facingX = lerp(e.facingX, fx, 0.2);
      e.facingY = lerp(e.facingY, fy, 0.2);
    }
    e.windUp += dt / type.windUp;
    e.swing = -1;
    if (e.windUp >= 1) attack(state, level, e, type, foe!, fx, fy, events);
    return;
  }
  const inRange = d <= type.range + foe!.r + e.r && (!type.ranged || turn.sees);
  if (!inRange && e.attackCooldown <= 0) endRun(state, e, type);
  if (inRange) {
    e.facingX = lerp(e.facingX, fx, 0.3);
    e.facingY = lerp(e.facingY, fy, 0.3);
    if (type.ranged && d < KITE_DISTANCE && !turn.rooted) steerTowards(map, e, e.x - fx, e.y - fy, type.speed * KITE_SPEED_SHARE, dt);
    // A sweeping blow waits until it has come round to face its foe, rather than cutting at the air behind it.
    if (e.attackCooldown <= 0 && (type.arc === undefined || facesWithin(e, fx, fy, type.arc / 2))) e.windUp = 0;
    return;
  }
  if (!turn.rooted) comeOn(turn, foe!, type.speed);
}

/** Whether a chase has gone past its leash: the hero more than the leash's distance from the enemy's home, or the enemy itself lured that far. */
function strayed({ state, enemy: e }: EnemyTurn<unknown>): boolean {
  const { hero, rules } = state;
  const reach = rules.leash.distance;
  return dist(hero.x, hero.y, e.homeX, e.homeY) > reach || dist(e.x, e.y, e.homeX, e.homeY) > reach;
}

function attack(state: GameState, level: LevelState, e: Enemy, type: EnemyType, foe: Foe, fx: number, fy: number, events: SimEvent[]): void {
  e.windUp = -1;
  const power = type.combo && blowsLanded(e) + 1 >= type.combo.blows ? type.combo.finisher ?? 1 : 1;
  e.attackCooldown = cooldownAfterBlow(state, e, type);
  if (type.followThrough) e.memory[FOLLOWING_THROUGH] = type.followThrough;
  if (type.ranged) {
    const x = e.x + fx * SHOT_OFFSET;
    const y = e.y + fy * SHOT_OFFSET;
    state.projectiles.push({
      kind: 'shot', x, y, prevX: x, prevY: y, vx: fx * SHOT_SPEED, vy: fy * SHOT_SPEED, life: SHOT_LIFETIME,
      damage: enemyDamage(state, e, int(state.rng, type.damage[0], type.damage[1])),
      ...(e.ally ? { fromAlly: true } : {}),
    });
    events.push({ type: 'ShotFired', enemyId: e.id });
    e.swing = 0.5;
    return;
  }
  e.swing = 0.4;
  events.push({ type: 'Swung', actorId: e.id });
  const roll = () => Math.round(enemyDamage(state, e, int(state.rng, type.damage[0], type.damage[1])) * power);
  if (type.arc === undefined) {
    if (reaches(e, type, foe)) strike(state, e, foe, roll(), fx, fy, events);
    return;
  }
  const struck = sweptBy(state, level, e, type, type.arc);
  const amount = struck.length > 0 ? roll() : 0;
  for (const other of struck) strike(state, e, other, amount, fx, fy, events);
}

/** Whether `e` faces the way (`fx`, `fy`), a unit vector, to within `angle` radians. */
function facesWithin(e: Enemy, fx: number, fy: number, angle: number): boolean {
  const facing = Math.hypot(e.facingX, e.facingY) || 1;
  return (e.facingX * fx + e.facingY * fy) / facing >= Math.cos(angle);
}

/** Whether a melee blow from `e` reaches `foe`, who may have stepped a little away as it wound up. */
const reaches = (e: Enemy, type: EnemyType, foe: Foe): boolean => dist(e.x, e.y, foe.x, foe.y) <= type.range + foe.r + e.r + MELEE_GRACE;

/** Everyone standing on the other side from `e` that its blow reaches, within `arc` radians either side of its facing. */
function sweptBy(state: GameState, level: LevelState, e: Enemy, type: EnemyType, arc: number): Foe[] {
  const others: Foe[] = e.ally ? level.enemies : [state.hero, ...level.allies];
  const facing = Math.hypot(e.facingX, e.facingY) || 1;
  const leastAhead = Math.cos(arc);
  return others.filter((o) => {
    if (o.dead || !reaches(e, type, o)) return false;
    const d = dist(e.x, e.y, o.x, o.y);
    return d === 0 || ((o.x - e.x) * e.facingX + (o.y - e.y) * e.facingY) / (d * facing) >= leastAhead;
  });
}

/**
 * How long until its next blow: a short gap within a run of blows (`EnemyType.combo`), counting the blow, and its kind's
 * cooldown, varied a little, after a run's last or a single blow.
 */
function cooldownAfterBlow(state: GameState, e: Enemy, type: EnemyType): number {
  if (type.combo) {
    const landed = (e.memory[COMBO_BLOWS] ?? 0) + 1;
    if (landed < type.combo.blows) {
      e.memory[COMBO_BLOWS] = landed;
      return type.combo.gapSeconds;
    }
    e.memory[COMBO_BLOWS] = 0;
  }
  return type.cooldown * range(state.rng, 1 - COOLDOWN_VARIATION, 1 + COOLDOWN_VARIATION);
}

/** A run of blows its foe has stepped out of before the next is due ends there, with the pause after a run. */
function endRun(state: GameState, e: Enemy, type: EnemyType): void {
  if (!type.combo || !e.memory[COMBO_BLOWS]) return;
  e.memory[COMBO_BLOWS] = 0;
  e.attackCooldown = type.cooldown * range(state.rng, 1 - COOLDOWN_VARIATION, 1 + COOLDOWN_VARIATION);
}

/** How many blows of its run (`EnemyType.combo`) an enemy has landed so far, so 0 for the first. */
export const blowsLanded = (e: Enemy): number => e.memory[COMBO_BLOWS] ?? 0;

/** Whether an enemy is partway through a run of blows (`EnemyType.combo`): one or more landed, more to come. */
export const inRun = (e: Enemy): boolean => (e.memory[COMBO_BLOWS] ?? 0) > 0;

/** Drops a run of blows partway through, such as for another attack, with no pause after it. */
export function forgetRun(e: Enemy): void {
  e.memory[COMBO_BLOWS] = 0;
}

/** A blow landing on its foe: the hero, one of its allies, or, struck by an ally, one of the hero's enemies. */
function strike(state: GameState, e: Enemy, foe: Foe, amount: number, fx: number, fy: number, events: SimEvent[]): void {
  if (foe === state.hero) hurtHero(state, amount, events);
  else if (e.ally) damageEnemy(state, foe as Enemy, amount, false, fx, fy, 0, events);
  else hurtAlly(state, foe as Enemy, amount, events);
}
