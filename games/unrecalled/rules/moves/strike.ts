import { dist, lerp } from '../../../../engine/core/math';
import { int, range } from '../../../../engine/core/rng';
import { damageEnemy, hurtAlly, hurtHero } from '../combat';
import type { EnemyType } from '../content';
import type { EnemyTurn, Foe } from '../enemy-brain';
import { enemyDamage } from '../enemy-strength';
import type { Enemy, GameState, LevelState, SimEvent } from '../state';
import type { MoveType } from './move';
import { MOVES } from './names';

/** A melee strike still lands if its foe moved this little out of range during the wind-up. */
const MELEE_GRACE = 0.35;
const SHOT_SPEED = 8;
const SHOT_LIFETIME = 1.2;
const SHOT_OFFSET = 0.3;
const COOLDOWN_VARIATION = 0.15;
/** How quickly a blow that doesn't sweep follows its foe round as it winds up: the share of the way each step. */
const AIM_FOLLOW = 0.2;
/** A blow is due once this little of its wind-up is left, so steps adding up short of it in floating point don't run one over. */
const EPSILON = 1e-6;

/**
 * What a striking enemy keeps in its memory: how many blows of its run (`EnemyType.combo`) have landed, and how far
 * into its strike its blow lands.
 */
const MEMORY = { blows: 'comboBlows', blowAt: 'blowAt' } as const;

/**
 * A blow at its foe: it winds up for its kind's `windUp`, the blow landing at its end, a shot fired for a kind that
 * shoots, then stands through its `followThrough`, if it has one, as one move. A blow that doesn't sweep follows its
 * foe round as it winds up; a sweeping one (`arc`) keeps the aim it started with, so stepping round it escapes it. Each
 * blow of a run is a move of its own, by its name in the kind's `combo.names`, playing the clip of that name; otherwise
 * it plays `attack`.
 */
export const STRIKE_MOVE: MoveType = {
  start({ enemy: e, type, memory }) {
    memory[MEMORY.blowAt] = type.windUp;
    const names = type.combo?.names;
    const name = names?.length ? names[blowsLanded(e) % names.length]! : undefined;
    return {
      name: name ?? (type.ranged ? 'shoot' : MOVES.strike), clip: name ?? 'attack', length: type.windUp + (type.followThrough ?? 0),
    };
  },
  run(turn, move) {
    const { enemy: e, type, foe, memory, dt } = turn;
    const blowAt = memory[MEMORY.blowAt]!;
    if (move.seconds >= blowAt - EPSILON || !foe) return;
    const d = dist(e.x, e.y, foe.x, foe.y) || 1;
    const fx = (foe.x - e.x) / d;
    const fy = (foe.y - e.y) / d;
    if (type.arc === undefined) {
      e.facingX = lerp(e.facingX, fx, AIM_FOLLOW);
      e.facingY = lerp(e.facingY, fy, AIM_FOLLOW);
    }
    if (move.seconds + dt >= blowAt - EPSILON) blow(turn, foe, fx, fy);
  },
};

/** Whether an enemy is winding up a blow, before it lands. */
export const windingUp = (e: Enemy): boolean => windUpShare(e) >= 0;

/** How far through winding up its blow an enemy is, from 0 as it starts to 1 as it lands; -1 if it isn't winding one up. */
export function windUpShare(e: Enemy): number {
  const blowAt = e.memory[MEMORY.blowAt] ?? 0;
  if (e.dead || e.move.type !== MOVES.strike || e.move.seconds >= blowAt) return -1;
  return e.move.seconds / blowAt;
}

/** How many seconds into its strike an enemy's blow lands; -1 if it isn't striking. */
export function blowAt(e: Enemy): number {
  return striking(e) ? e.memory[MEMORY.blowAt] ?? 0 : -1;
}

/** Whether an enemy is in a strike, winding up, landing or following its blow through. */
export const striking = (e: Enemy): boolean => !e.dead && e.move.type === MOVES.strike;

function blow(turn: EnemyTurn<unknown>, foe: Foe, fx: number, fy: number): void {
  const { state, level, enemy: e, type, events } = turn;
  const power = type.combo && blowsLanded(e) + 1 >= type.combo.blows ? type.combo.finisher ?? 1 : 1;
  e.attackCooldown = cooldownAfterBlow(state, e, type);
  if (type.ranged) {
    const x = e.x + fx * SHOT_OFFSET;
    const y = e.y + fy * SHOT_OFFSET;
    state.projectiles.push({
      kind: 'shot', x, y, prevX: x, prevY: y, vx: fx * SHOT_SPEED, vy: fy * SHOT_SPEED, life: SHOT_LIFETIME,
      damage: enemyDamage(state, e, int(state.rng, type.damage[0], type.damage[1])),
      ...(e.ally ? { fromAlly: true } : {}),
    });
    events.push({ type: 'ShotFired', enemyId: e.id });
    return;
  }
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
    const landed = blowsLanded(e) + 1;
    if (landed < type.combo.blows) {
      e.memory[MEMORY.blows] = landed;
      return type.combo.gapSeconds;
    }
    e.memory[MEMORY.blows] = 0;
  }
  return type.cooldown * range(state.rng, 1 - COOLDOWN_VARIATION, 1 + COOLDOWN_VARIATION);
}

/** A run of blows its foe has stepped out of before the next is due ends there, with the pause after a run. */
export function endRun(state: GameState, e: Enemy, type: EnemyType): void {
  if (!type.combo || !inRun(e)) return;
  e.memory[MEMORY.blows] = 0;
  e.attackCooldown = type.cooldown * range(state.rng, 1 - COOLDOWN_VARIATION, 1 + COOLDOWN_VARIATION);
}

/** How many blows of its run (`EnemyType.combo`) an enemy has landed so far, so 0 for the first. */
export const blowsLanded = (e: Enemy): number => e.memory[MEMORY.blows] ?? 0;

/** Whether an enemy is partway through a run of blows (`EnemyType.combo`): one or more landed, more to come. */
export const inRun = (e: Enemy): boolean => blowsLanded(e) > 0;

/** Drops a run of blows partway through, such as for another attack, with no pause after it. */
export function forgetRun(e: Enemy): void {
  e.memory[MEMORY.blows] = 0;
}

/** A blow landing on its foe: the hero, one of its allies, or, struck by an ally, one of the hero's enemies. */
function strike(state: GameState, e: Enemy, foe: Foe, amount: number, fx: number, fy: number, events: SimEvent[]): void {
  if (foe === state.hero) hurtHero(state, amount, events);
  else if (e.ally) damageEnemy(state, foe as Enemy, amount, false, fx, fy, 0, events);
  else hurtAlly(state, foe as Enemy, amount, events);
}

