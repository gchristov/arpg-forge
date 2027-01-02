import { dist } from '../../../../engine/core/math';
import { fightWithAbilities } from '../abilities';
import { brainOf, keepTime, sense, type EnemyBrain, type EnemyTurn } from '../enemy-brain';
import { currentLevel, type Enemy, type GameState, type LevelState, type SimEvent } from '../state';
import type { BreakCause, Move, MoveType } from './move';
import { enterDuePhase, kindNow } from './phases';
import { MOVES } from './names';
import { standardMove } from './standard-moves';

/** Seconds an open-ended move runs before its brain picks again, whatever happens meanwhile. */
export const DECISION_SECONDS = 0.25;
/** A move is over once this little of it is left, so steps adding up short of its length in floating point don't run one over. */
const EPSILON = 1e-6;

/**
 * Runs one living enemy for a step, always in exactly one move (`Enemy.move`). Its cooldown runs on and any knock-back
 * slides it; then the outside events that break a move come first (a stun, the fight being over); then, once its move
 * has ended, or at an open-ended move's decision point or the step its brain would pick another, its brain picks the
 * next from the situation at that moment, entering a phase its health has fallen into first, with the phase's entry
 * move if it has one. Nothing else cuts a move short. Then the move runs, and the enemy turns no faster than its kind
 * can.
 */
export function runEnemy(state: GameState, level: LevelState, enemy: Enemy, dt: number, events: SimEvent[]): void {
  let turn = enemyTurn(state, level, enemy, dt, events);
  const [wasX, wasY] = [enemy.facingX, enemy.facingY];
  if (keepUp(turn)) {
    sense(turn);
    mind(turn);
    if (enemy.mode === 'chase' && turn.foe) fightWithAbilities(state, level, enemy, turn.type, turn.distance, turn.sees, dt, events);
    turn = pickIfDue(turn);
    runMove(turn);
  }
  const { turnSpeed } = turn.type;
  if (turnSpeed !== undefined) turnNoFaster(enemy, wasX, wasY, turnSpeed * dt);
}

/** What a brain gets for one enemy this step, before `sense` has run. */
export function enemyTurn(state: GameState, level: LevelState, enemy: Enemy, dt: number, events: SimEvent[]): EnemyTurn<unknown> {
  const type = kindNow(state, enemy);
  const { brain, settings } = brainOf(state, type);
  return {
    state, level, enemy, type, brain, dt, events, settings, memory: enemy.memory, foe: null, distance: 0, sees: false,
    rooted: false,
  };
}

/**
 * Its time runs on (`keepTime`, and its brain's own); a stunned enemy is in its `stunned` move, breaking the one it
 * was in unless that carries on through a stun, such as a leap's flight. Whether it acts this step.
 */
export function keepUp(turn: EnemyTurn<unknown>): boolean {
  const { enemy: e, dt } = turn;
  keepTime(turn);
  turn.brain.keepTime?.(turn);
  if (e.stunnedFor <= 0) return true;
  e.stunnedFor = Math.max(0, e.stunnedFor - dt);
  if (e.move.type !== MOVES.stunned) {
    if (!breakMove(turn, 'stun')) return true;
    startMove(turn, MOVES.stunned);
  }
  e.moving = false;
  e.move.seconds += dt;
  // It ends as the stun does, however long another stun stretches it.
  e.move.length = e.move.seconds + e.stunnedFor;
  return false;
}

/**
 * What it has in mind: an idle enemy comes for its foe once it sees them, or the hero, hunting; a chasing one gives
 * up, breaking its move, once its foe is gone or the hero has been past its leash for the leash's grace, and walks
 * home; an ally with no foe left breaks off its strike.
 */
function mind(turn: EnemyTurn<unknown>): void {
  const { state, enemy: e, events, dt } = turn;
  if (e.mode === 'idle' && e.hunting && !state.hero.dead) e.mode = 'chase';
  if (e.mode === 'idle' && turn.sees) {
    e.mode = 'chase';
    if (!e.ally) events.push({ type: 'EnemyAlerted', enemyId: e.id });
  }
  if (e.mode !== 'chase') return;
  if (e.ally) {
    if (!turn.foe && !e.move.open) breakMove(turn, 'fightOver');
    return;
  }
  e.strayedFor = !e.hunting && strayed(turn) ? e.strayedFor + dt : 0;
  if (turn.foe && !(e.strayedFor > 0 && e.strayedFor >= state.rules.leash.graceSeconds)) return;
  if (!breakMove(turn, 'fightOver')) return;
  e.mode = 'return';
  e.path = null;
  e.strayedFor = 0;
  events.push({ type: 'EnemyGaveUp', enemyId: e.id });
}

/** Whether a chase has gone past its leash: the hero more than the leash's distance from the enemy's home, or the enemy itself lured that far. */
function strayed({ state, enemy: e }: EnemyTurn<unknown>): boolean {
  const { hero, rules } = state;
  const reach = rules.leash.distance;
  return dist(hero.x, hero.y, e.homeX, e.homeY) > reach || dist(e.x, e.y, e.homeX, e.homeY) > reach;
}

/**
 * Picks the next move once the one it's in has ended, or, open-ended, at its decision point or the step its brain
 * would pick another; a phase its health has fallen into comes first. The turn it fights on from, its kind and brain
 * those of its phase.
 */
function pickIfDue(turn: EnemyTurn<unknown>): EnemyTurn<unknown> {
  const { enemy: e } = turn;
  const move = e.move;
  const ended = move.seconds >= move.length - EPSILON;
  if (!ended && !move.open) return turn;
  const phase = enterDuePhase(turn.state, e);
  if (phase) {
    const { foe, distance, sees, rooted } = turn;
    const now = Object.assign(enemyTurn(turn.state, turn.level, e, turn.dt, turn.events), { foe, distance, sees, rooted });
    startMove(now, phase.enter ?? now.brain.choose(now));
    return now;
  }
  const next = turn.brain.choose(turn);
  if (ended || next !== move.type) startMove(turn, next);
  return turn;
}

function runMove(turn: EnemyTurn<unknown>): void {
  const { enemy: e } = turn;
  moveType(turn.brain, e.move.type).run(turn, e.move);
  e.move.seconds += turn.dt;
}

/** Starts the move of type `type` now, in place of the one it was in. */
export function startMove(turn: EnemyTurn<unknown>, type: string): Move {
  const { enemy: e, state } = turn;
  const start = moveType(turn.brain, type).start(turn);
  e.move = {
    type, name: start.name ?? type, clip: start.clip, seconds: 0, length: start.length ?? DECISION_SECONDS,
    open: start.length === undefined, startedAt: state.time, ...(start.pose ? { pose: start.pose } : {}),
  };
  return e.move;
}

/**
 * Breaks the move an enemy is in, for an outside event (`BreakCause`), unless it carries on through it, leaving it
 * standing for its brain to pick afresh. Whether it broke.
 */
export function breakMove(turn: Pick<EnemyTurn<unknown>, 'state' | 'level' | 'enemy' | 'type' | 'brain' | 'events' | 'settings'>, cause: BreakCause): boolean {
  const { enemy: e } = turn;
  const move = e.move;
  const type = moveType(turn.brain, move.type);
  if (cause !== 'death' && type.holds?.(move, cause)) return false;
  type.broken?.({ ...turn, memory: e.memory }, move, cause);
  e.move = stillMove(cause === 'death' ? MOVES.down : MOVES.stand, turn.state.time);
  return true;
}

/** Breaks the move an enemy is in for an outside event (`breakMove`), from outside its step, such as a blow landing. */
export function breakEnemyMove(state: GameState, enemy: Enemy, cause: BreakCause, events: SimEvent[]): boolean {
  return breakMove(enemyTurn(state, currentLevel(state), enemy, 0, events), cause);
}

/** Holds an enemy still in its `held` move, as the arena does while its machines don't fight back. */
export function hold(turn: EnemyTurn<unknown>): void {
  if (turn.enemy.move.type === MOVES.held) return;
  breakMove(turn, 'held');
  startMove(turn, MOVES.held);
}

/** A move of standing still, as a machine comes into the world, a move is broken off or it dies. */
export const stillMove = (name: string, time: number): Move => ({
  type: name, name, clip: null, seconds: 0, length: 0, open: false, startedAt: time,
});

function moveType(brain: EnemyBrain<unknown>, type: string): MoveType {
  const found = brain.moves?.[type] ?? standardMove(type);
  if (!found) throw new Error(`unknown move: ${type}`);
  return found;
}

/** Holds back how far an enemy turned this step, from facing (`wasX`, `wasY`), to at most `most` radians. */
export function turnNoFaster(enemy: Enemy, wasX: number, wasY: number, most: number): void {
  const was = Math.atan2(wasY, wasX);
  const now = Math.atan2(enemy.facingY, enemy.facingX);
  const turned = Math.atan2(Math.sin(now - was), Math.cos(now - was));
  if (Math.abs(turned) <= most || Math.hypot(enemy.facingX, enemy.facingY) < 1e-6) return;
  const to = was + Math.sign(turned) * most;
  enemy.facingX = Math.cos(to);
  enemy.facingY = Math.sin(to);
}
