import { dist, lerp } from '../../../../engine/core/math';
import { int } from '../../../../engine/core/rng';
import { isBlocked } from '../../../../engine/world/collision';
import { hasLineOfSight } from '../../../../engine/world/line-of-sight';
import type { AbilityContext } from '../abilities';
import { damageEnemy, hurtAlly, hurtHero } from '../combat';
import { facesWithin, type EnemyTurn, type Foe } from '../enemy-brain';
import { enemyDamage } from '../enemy-strength';
import { knockBack } from '../knockback';
import { shoveHero } from '../shove';
import type { Enemy } from '../state';
import type { Move, MoveStart, MoveType } from './move';
import { forgetRun } from './strike';

/**
 * A charge along a straight line, the charger's attack in many action games (Diablo's Goatmen and Hell Bovines, the
 * Souls games' charging knights): from middle range it lines up on its foe, winds up on the spot, its line fixed where
 * its foe stood as the wind-up began, then blasts along that line at speed, hurting whoever is in its path once each,
 * and stands open while it recovers. A step aside during the wind-up dodges it. In tiles and seconds:
 *
 * - `minRange` and `maxRange`: it charges at a foe in its sight this far away, centre to centre, once `cooldown` has
 *   passed since it last began a wind-up.
 * - `windUp`: it stands this long, the line fixed as it starts.
 * - `speed`: it charges this fast, `overshoot` past where its foe stood, or until a wall stops it, skidding to a stop
 *   over its last `skid` of it, slowing to a quarter of its speed, rather than halting dead.
 * - `damage`: what it deals each one in its path, grown by its strength as a blow is, knocking them `knockBack` along
 *   the line.
 * - `recover`: it stands this long after the charge, open, before fighting on.
 */
export interface ChargeSettings {
  minRange: number;
  maxRange: number;
  windUp: number;
  speed: number;
  overshoot: number;
  skid: number;
  damage: [number, number];
  knockBack: number;
  recover: number;
  cooldown: number;
}

/** The charge's moves, in order: turning on the spot to line up, winding up, charging and recovering. */
export const CHARGE_MOVES = { aim: 'chargeAim', windUp: 'chargeWindUp', charge: 'charge', recover: 'chargeRecover' } as const;

/**
 * What its look plays: a clip over the wind-up and one over the recovery, by the look's names for them, and the pose
 * it holds, looped, while it charges.
 */
export const CHARGE_CLIPS = { windUp: 'chargeWindUp', recover: 'chargeRecover', charging: 'charge' } as const;

/**
 * The signals a charge sends, from the machine (`actorId`): as it locks its line and winds up (`locked`, at the end of
 * its line, `seconds` until it charges, the way it will go in `dirX` and `dirY`), as it sets off (`started`), as it
 * strikes someone in its path (`struck`, where they stand), as it stops, its line run or a wall in the way (`stopped`),
 * and when its wind-up is broken off, such as by a stun (`broken`).
 */
export const CHARGE_SIGNALS = {
  locked: 'chargeLocked', started: 'chargeStarted', struck: 'chargeStruck', stopped: 'chargeStopped', broken: 'chargeBroken',
} as const;

/** Where a machine is in a charge once it has locked its line. */
export type ChargePhase = 'windUp' | 'charge' | 'recover';

/** What a charging machine keeps in its memory: its line, how far it has left to go, and its wait for the next. */
const MEMORY = {
  fromX: 'chargeFromX', fromY: 'chargeFromY', dirX: 'chargeDirX', dirY: 'chargeDirY', length: 'chargeLength',
  left: 'chargeLeft', skid: 'chargeSkid', cooldown: 'chargeCooldown',
} as const;
/** Kept for each one it has struck this charge, by their id, so it strikes each once. */
const STRUCK = 'chargeStruck';
/** It strikes whoever its body comes within this much of, past touching. */
const CONTACT = 0.15;
/** How nearly it must face its foe to wind up: 10°. Further off, it turns on the spot first (`aim`). */
const AIMED = Math.PI / 18;
/** How quickly it turns to its foe as it aims: the share of the way each step. */
const TURN = 0.2;
/** The least share of its speed a charge slows to as it skids to a stop. */
const SKID_SLOWEST = 0.25;
/** A charge is over once this little of it is left, so steps adding up short of it in floating point don't run one over. */
const EPSILON = 1e-6;

/** Where a machine is in a charge, or null if it isn't charging. */
export function chargePhase(e: Enemy): ChargePhase | null {
  if (e.dead) return null;
  switch (e.move.type) {
    case CHARGE_MOVES.windUp: return 'windUp';
    case CHARGE_MOVES.charge: return 'charge';
    case CHARGE_MOVES.recover: return 'recover';
    default: return null;
  }
}

/**
 * The line a machine winding up or charging will go along: from where it set off to where it stops if nothing does
 * first, how far either side of it a body it strikes can come (`halfWidth`: a body whose edge comes that close to the
 * line is struck), and how far through its wind-up it is, from 0 to 1 (1 once it charges); null if it isn't winding up
 * or charging.
 */
export function chargeLine(
  e: Enemy,
): { fromX: number; fromY: number; toX: number; toY: number; halfWidth: number; progress: number } | null {
  const phase = chargePhase(e);
  if (phase !== 'windUp' && phase !== 'charge') return null;
  const m = e.memory;
  const length = m[MEMORY.length]!;
  return {
    fromX: m[MEMORY.fromX]!, fromY: m[MEMORY.fromY]!,
    toX: m[MEMORY.fromX]! + m[MEMORY.dirX]! * length, toY: m[MEMORY.fromY]! + m[MEMORY.dirY]! * length,
    halfWidth: e.r + CONTACT,
    progress: phase === 'charge' || e.move.length <= 0 ? 1 : Math.min(1, e.move.seconds / e.move.length),
  };
}

/** How far into its skid a charging machine is, from 0 as it starts skidding to 1 as it stops; 0 if it isn't skidding. */
export function chargeSkid(e: Enemy): number {
  const skid = e.memory[MEMORY.skid] ?? 0;
  if (chargePhase(e) !== 'charge' || skid <= 0) return 0;
  const left = e.memory[MEMORY.left] ?? 0;
  return left >= skid ? 0 : 1 - left / skid;
}

/** The share of its full speed a charge goes at with `left` of it to go: all of it, then slowing over its skid. */
export function chargePace(left: number, skid: number): number {
  return skid > 0 && left < skid ? Math.max(SKID_SLOWEST, left / skid) : 1;
}

/** Seconds until a machine can charge again; 0 once it can. */
export const chargeCooldown = (e: Enemy): number => e.memory[MEMORY.cooldown] ?? 0;

/** Counts a machine's wait for its next charge down, each step, stunned or not. */
export function keepChargeTime(e: Enemy, dt: number): void {
  e.memory[MEMORY.cooldown] = Math.max(0, chargeCooldown(e) - dt);
}

/**
 * Whether it can charge at its foe now: chasing, off its wait, its foe in its sight within its range, with nothing in
 * the way of its body between them. On the hero's side it never charges.
 */
export function canCharge(turn: EnemyTurn<unknown>, s: ChargeSettings): boolean {
  const { enemy: e, foe, distance, level } = turn;
  if (e.ally || e.mode !== 'chase' || !foe || !turn.sees || turn.rooted || chargeCooldown(e) > 0) return false;
  if (distance < s.minRange || distance > s.maxRange) return false;
  return hasLineOfSight(level.level.map, e.x, e.y, foe.x, foe.y, e.r);
}

/** The next part of a charge under way, as the one it's in ends: the charge after its wind-up, the recovery after it. */
export function chargeFollowUp(turn: EnemyTurn<unknown>): string | null {
  const last = turn.enemy.move.type;
  if (last === CHARGE_MOVES.windUp) return CHARGE_MOVES.charge;
  if (last === CHARGE_MOVES.charge) return CHARGE_MOVES.recover;
  return null;
}

/**
 * A charge to start, if it can charge: winding up, or turning on the spot to face its foe first if it doesn't; null if
 * it can't.
 */
export function chargeStart(turn: EnemyTurn<unknown>, s: ChargeSettings): string | null {
  if (!canCharge(turn, s)) return null;
  return facesWithin(turn.enemy, turn.foe!, AIMED) ? CHARGE_MOVES.windUp : CHARGE_MOVES.aim;
}

/** The charge's moves, for a brain to hand over in its `moves`, with its settings found in the brain's by `of`. */
export function chargeMoves<S>(of: (settings: S) => ChargeSettings): Record<string, MoveType<S>> {
  return {
    [CHARGE_MOVES.aim]: { start: () => ({ clip: null }), run: aim },
    [CHARGE_MOVES.windUp]: {
      start: (turn) => lock(turn, of(turn.settings)),
      run: ({ enemy: e }) => faceAlong(e),
      broken: (hit, move) => breakOff(hit, move, of(hit.settings)),
    },
    [CHARGE_MOVES.charge]: {
      start: (turn) => setOff(turn, of(turn.settings)),
      run: (turn, move) => charge(turn, move, of(turn.settings)),
      // Nothing but death stops it once it's off: its momentum carries it.
      holds: () => true,
    },
    [CHARGE_MOVES.recover]: {
      start: ({ settings }) => ({ clip: CHARGE_CLIPS.recover, length: of(settings).recover }),
      run: ({ enemy: e }) => void (e.moving = false),
    },
  };
}

/** Standing where it is, it turns to face its foe before it winds up. */
function aim({ enemy: e, foe }: EnemyTurn<unknown>): void {
  e.path = null;
  if (!foe) return;
  const d = dist(e.x, e.y, foe.x, foe.y) || 1;
  e.facingX = lerp(e.facingX, (foe.x - e.x) / d, TURN);
  e.facingY = lerp(e.facingY, (foe.y - e.y) / d, TURN);
}

/**
 * Its line is fixed where its foe stands now, running on `overshoot` past them; its wait for the next starts here, so
 * one broken off isn't tried again at once.
 */
function lock(turn: EnemyTurn<unknown>, s: ChargeSettings): MoveStart {
  const { enemy: e, foe, memory, events } = turn;
  const d = dist(e.x, e.y, foe!.x, foe!.y) || 1;
  const dirX = (foe!.x - e.x) / d;
  const dirY = (foe!.y - e.y) / d;
  memory[MEMORY.fromX] = e.x;
  memory[MEMORY.fromY] = e.y;
  memory[MEMORY.dirX] = dirX;
  memory[MEMORY.dirY] = dirY;
  memory[MEMORY.length] = d + s.overshoot;
  memory[MEMORY.cooldown] = s.cooldown;
  e.path = null;
  forgetRun(e);
  const length = d + s.overshoot;
  events.push({
    type: 'Signal', name: CHARGE_SIGNALS.locked, x: e.x + dirX * length, y: e.y + dirY * length, actorId: e.id,
    seconds: s.windUp, dirX, dirY,
  });
  return { clip: CHARGE_CLIPS.windUp, length: s.windUp };
}

/** Winding up, it keeps turned along its line. */
function faceAlong(e: Enemy): void {
  e.moving = false;
  e.facingX = lerp(e.facingX, e.memory[MEMORY.dirX]!, TURN);
  e.facingY = lerp(e.facingY, e.memory[MEMORY.dirY]!, TURN);
}

/** A wind-up broken off, such as by a stun: no charge, and the full wait before the next. */
function breakOff({ enemy: e, memory, events }: AbilityContext<unknown>, _move: Move, s: ChargeSettings): void {
  memory[MEMORY.cooldown] = s.cooldown;
  events.push({ type: 'Signal', name: CHARGE_SIGNALS.broken, x: e.x, y: e.y, actorId: e.id });
}

function setOff(turn: EnemyTurn<unknown>, s: ChargeSettings): MoveStart {
  const { enemy: e, memory, events } = turn;
  for (const key of Object.keys(memory)) if (key.startsWith(STRUCK)) delete memory[key];
  // It sets off from where it stands now, along its line, as far as the line's end.
  const length = Math.max(0, memory[MEMORY.length]! - dist(e.x, e.y, memory[MEMORY.fromX]!, memory[MEMORY.fromY]!));
  memory[MEMORY.left] = length;
  memory[MEMORY.skid] = s.skid;
  events.push({
    type: 'Signal', name: CHARGE_SIGNALS.started, x: e.x, y: e.y, actorId: e.id, seconds: length / s.speed,
    dirX: memory[MEMORY.dirX], dirY: memory[MEMORY.dirY],
  });
  return { clip: null, pose: CHARGE_CLIPS.charging, length: Math.max(EPSILON, length / s.speed) };
}

/**
 * Charging, it goes straight along its line, striking each one on the other side its body meets, once, and stops at
 * its line's end or short of a wall.
 */
function charge(turn: EnemyTurn<unknown>, move: Move, s: ChargeSettings): void {
  const { enemy: e, level, memory, dt } = turn;
  const dirX = memory[MEMORY.dirX]!;
  const dirY = memory[MEMORY.dirY]!;
  e.facingX = dirX;
  e.facingY = dirY;
  e.path = null;
  const stride = Math.min(memory[MEMORY.left]!, s.speed * chargePace(memory[MEMORY.left]!, s.skid) * dt);
  const x = e.x + dirX * stride;
  const y = e.y + dirY * stride;
  if (isBlocked(level.level.map, x, y, e.r)) {
    stop(turn, move);
    return;
  }
  e.x = x;
  e.y = y;
  e.moving = true;
  memory[MEMORY.left] = memory[MEMORY.left]! - stride;
  strikeInPath(turn, s, dirX, dirY);
  if (memory[MEMORY.left]! <= EPSILON) stop(turn, move);
  else if (move.seconds + dt >= move.length - EPSILON) move.length += dt;
}

/** It comes to a stop where it is, its charge over this step. */
function stop({ enemy: e, memory, events, dt }: EnemyTurn<unknown>, move: Move): void {
  memory[MEMORY.left] = 0;
  move.length = move.seconds + dt;
  events.push({ type: 'Signal', name: CHARGE_SIGNALS.stopped, x: e.x, y: e.y, actorId: e.id });
}

/** Each one on the other side its body meets, not yet struck this charge, is struck and knocked along its line. */
function strikeInPath(turn: EnemyTurn<unknown>, s: ChargeSettings, dirX: number, dirY: number): void {
  const { state, level, enemy: e, memory, events } = turn;
  const others: Foe[] = e.ally ? level.enemies : [state.hero, ...level.allies];
  for (const o of others) {
    const key = `${STRUCK}${o.id}`;
    if (o.dead || memory[key] || dist(e.x, e.y, o.x, o.y) > e.r + o.r + CONTACT) continue;
    memory[key] = 1;
    const amount = enemyDamage(state, e, int(state.rng, s.damage[0], s.damage[1]));
    events.push({ type: 'Signal', name: CHARGE_SIGNALS.struck, x: o.x, y: o.y, actorId: e.id, dirX, dirY });
    if (o === state.hero) {
      hurtHero(state, amount, events);
      // Only a hit that reaches it knocks it back: nothing moves it while it's out of harm's way, such as dashing.
      if (state.hero.lastHurtAt === state.time) shoveHero(state, dirX, dirY, s.knockBack, events);
    } else if (e.ally) {
      damageEnemy(state, o as Enemy, amount, false, dirX, dirY, s.knockBack, events);
    } else {
      hurtAlly(state, o as Enemy, amount, events);
      if (!(o as Enemy).dead) knockBack(o as Enemy, dirX, dirY, s.knockBack);
    }
  }
}
