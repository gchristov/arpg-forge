import { dist } from '../../../engine/core/math';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import type { AbilityContext } from './abilities';
import type { EnemyType, GameContent, LeashRules } from './content';
import { slide } from './knockback';
import { attackOf, closeTo, nextBlow } from './moves/attacks';
import type { MoveType } from './moves/move';
import { MOVES } from './moves/names';
import type { Enemy, GameState, Hero, LevelState, SimEvent } from './state';

/** How far enemies chase when a game doesn't say: until lured 16 tiles from home, or the hero is that far from it. */
export const DEFAULT_LEASH: LeashRules = { distance: 16, graceSeconds: 0 };

/**
 * Who an enemy fights: the hero or one of its allies; and who one of the hero's allies fights: one of the hero's
 * enemies.
 */
export type Foe = Hero | Enemy;

/** What a brain and its moves get each step they run one living enemy. */
export interface EnemyTurn<Settings> {
  state: GameState;
  level: LevelState;
  enemy: Enemy;
  /** Its kind's numbers, as they stand in the phase it's in (`EnemyType.phases`). */
  type: EnemyType;
  /** Its kind's brain, in the phase it's in. */
  brain: EnemyBrain<unknown>;
  dt: number;
  events: SimEvent[];
  /** This enemy kind's settings for its brain, from its `brain`. */
  settings: Settings;
  /** What the brain, its moves and the enemy's abilities keep on this one enemy between steps. */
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
 * What runs one kind of enemy, as a game writes it: the small choice of its next move from the situation, made each
 * time its move ends (`moves/runner.ts`), from the standard moves (`moves/standard-moves.ts`) and its own. A kind
 * without one of its own runs `STANDARD_BRAIN`. A game that wants one defines it in its extensions, hands it over in
 * its content's `brains` and names it, with its settings, in the kind's `brain`.
 */
export interface EnemyBrain<Settings = never> {
  /**
   * The type of move it starts next, by name, picked from the situation as its move ends: where its foe is, whether it
   * faces them, its cooldowns and the move it has just finished (`enemy.move`), for a follow-up. It changes nothing.
   */
  choose(turn: EnemyTurn<Settings>): string;
  /** Its own moves, by the names it picks them by, on top of the standard ones. */
  moves?: Record<string, MoveType<Settings>>;
  /** Each step, stunned or not, before anything else: its own timers, such as the wait between leaps. */
  keepTime?(turn: EnemyTurn<Settings>): void;
  /** Each time the enemy is hurt, before its abilities hear of it. */
  hurt?(hit: AbilityContext<Settings>): void;
  /** The kinds of enemy it can bring into the world, so content checks know they appear. */
  bringsIn?(settings: Settings): string[];
  /** Mistakes in an enemy kind's settings for it, for the content checks. */
  check?(settings: Settings, content: GameContent): string[];
}

/**
 * The standard brain: idle, it wanders near home until it sees the hero or an ally of theirs; chasing, it walks after
 * the nearest of them until its next blow reaches them and strikes, once its blow is due, coming round first if its
 * blow sweeps, until it gives up;
 * then it goes home, paying them no heed. On the hero's side it fights the nearest enemy it sees and otherwise follows
 * the hero, never giving up or going home.
 */
export const STANDARD_BRAIN: EnemyBrain<unknown> = { choose: chooseStandard };

/** The standard brain's choice of its next move. */
export function chooseStandard(turn: EnemyTurn<unknown>): string {
  const { enemy: e, type, foe } = turn;
  if (e.mode === 'idle') return e.ally ? MOVES.follow : MOVES.wander;
  if (e.mode === 'return') return MOVES.goHome;
  if (!foe) return MOVES.follow;
  if (!inReach(turn)) return MOVES.walk;
  if (e.attackCooldown > 0) return MOVES.wait;
  // A sweeping blow waits until it has come round to face its foe, rather than cutting at the air behind it.
  const { arc } = attackOf(type, nextBlow(e, type));
  if (arc !== undefined && !facesWithin(e, foe, arc / 2)) return MOVES.turn;
  return MOVES.strike;
}

/**
 * Whether its foe is within its reach: near enough for its next blow's weapon to reach as far into them as it's
 * meant to (`closeTo`), or, for a kind that shoots, in range and in its sight.
 */
export function inReach(turn: EnemyTurn<unknown>): boolean {
  const { enemy: e, type, foe, distance } = turn;
  if (!foe) return false;
  if (type.ranged) return distance <= type.range + foe.r + e.r && turn.sees;
  return distance <= closeTo(attackOf(type, nextBlow(e, type)), foe.r);
}

/** Whether `e` faces `to` to within `angle` radians. */
export function facesWithin(e: Enemy, to: { x: number; y: number }, angle: number): boolean {
  const d = Math.hypot(to.x - e.x, to.y - e.y) * (Math.hypot(e.facingX, e.facingY) || 1);
  return d < 1e-6 || ((to.x - e.x) * e.facingX + (to.y - e.y) * e.facingY) / d >= Math.cos(angle);
}

/** The kind's brain and its settings: its own, or the standard one. */
export function brainOf(state: GameState, type: EnemyType): { brain: EnemyBrain<unknown>; settings: unknown } {
  const [name, settings] = Object.entries(type.brain ?? {})[0] ?? [];
  const own = name === undefined ? undefined : state.behaviours.brains[name];
  return own ? { brain: own, settings } : { brain: STANDARD_BRAIN, settings: undefined };
}

/** Its cooldown runs on, and any knock-back slides it. */
export function keepTime({ enemy: e, level, dt }: EnemyTurn<unknown>): void {
  e.attackCooldown -= dt;
  slide(level.level.map, e, dt);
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
