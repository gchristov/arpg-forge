import { dist, lerp } from '../../../engine/core/math';
import { int } from '../../../engine/core/rng';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { hurtAlly, hurtHero } from '../rules/combat';
import { enemyDamage } from '../rules/enemy-strength';
import { chooseStandard, facesWithin, type EnemyBrain, type EnemyTurn } from '../rules/enemy-brain';
import type { AbilityContext } from '../rules/abilities';
import type { Move, MoveStart, MoveType } from '../rules/moves/move';
import { forgetRun } from '../rules/moves/strike';
import type { Enemy } from '../rules/state';

/**
 * A machine that leaps onto its foe from middle range, as its brain (`LEAP_BRAIN`, named `leap` in its kind's `brain`),
 * fighting by the standard brain otherwise. In tiles and seconds:
 *
 * - `minRange` and `maxRange`: it leaps at a foe in its sight this far away, centre to centre, once `cooldown` has
 *   passed since it last landed.
 * - `scan`: it first stands this long, its eyes scanning its foe, then locks on: the spot it will land on is fixed
 *   where its foe stands at the scan's end.
 * - `windUp`: then it crouches this long, straight from the scan.
 * - `flight`: it flies to that spot along an arc in this long.
 * - `damage` and `radius`: landing, it hurts everyone on its foe's side standing within `radius` of the spot, each by
 *   the same roll from `damage`, grown by its strength as a blow is.
 * - `recover`: it stands this long after landing before fighting on.
 */
export interface LeapSettings {
  minRange: number;
  maxRange: number;
  scan: number;
  windUp: number;
  flight: number;
  recover: number;
  cooldown: number;
  damage: [number, number];
  radius: number;
}

/** The brain's name in an enemy kind's `brain`. */
export const LEAP = 'leap';

/**
 * The signals a leap sends, each from the machine (`actorId`), at the spot it lands on (`x`, `y`), `radius` round:
 * as its scan locks on and it crouches (`crouched`, `seconds` until it leaves the floor), as it leaves the floor (`leapt`, `seconds` until
 * it lands, the way it flies in `dirX` and `dirY`), as it lands (`landed`), and when a crouch is broken off, such as by
 * a stun (`broken`).
 */
export const LEAP_SIGNALS = { crouched: 'leapCrouched', leapt: 'leapt', landed: 'leapLanded', broken: 'leapBroken' } as const;

/** The leap's moves, in order: turning on the spot to aim, scanning its foe, crouching, flying and recovering. */
export const LEAP_MOVES = { aim: 'aim', scan: 'scan', crouch: 'crouch', flight: 'flight', recover: 'recover' } as const;

/** Where a machine is in a leap once it has started: its crouch, its flight (landing at its end) and its recovery. */
export type LeapPhase = 'crouch' | 'flight' | 'recover';

/**
 * The clips each part of a leap plays, by the look's names for them: the crouch, the time off the floor and the
 * landing, each stretched over its move.
 */
export const LEAP_CLIPS = { crouch: 'leapCrouch', flight: 'leapFlight', land: 'leapLand' } as const;

/** What a leaping machine keeps in its memory: where it left from and where it lands, and how long until it can leap again. */
const MEMORY = {
  fromX: 'leapFromX', fromY: 'leapFromY', toX: 'leapToX', toY: 'leapToY', cooldown: 'leapCooldown',
  scanX: 'leapScanX', scanY: 'leapScanY',
} as const;
/** How quickly it turns to face the spot as it crouches, and its foe as it aims and recovers: the share of the way each step. */
const TURN = 0.15;
/** A flight is over once this little of it is left, so steps adding up short of it in floating point don't run one over. */
const EPSILON = 1e-6;
/**
 * How nearly it must face its foe to start a leap, and the spot to leave the floor: 10°. Turned further off, it stops
 * and turns on the spot first (`aim`), so its crouch plays out in full, facing where it lands, the same length every
 * time, and it never leaps one way while looking another.
 */
const AIMED = Math.PI / 18;

/** Where a machine is in a leap, or null if it isn't leaping. */
export function leapPhase(e: Enemy): LeapPhase | null {
  const { type } = e.move;
  return !e.dead && (type === LEAP_MOVES.crouch || type === LEAP_MOVES.flight || type === LEAP_MOVES.recover) ? type : null;
}

/** Seconds a machine has been crouching for its leap, or 0 if it isn't crouching. */
export const crouchedFor = (e: Enemy): number => (leapPhase(e) === 'crouch' ? e.move.seconds : 0);

/** Where a leaping machine will land, or null if it isn't leaping. */
export function leapSpot(e: Enemy): { x: number; y: number } | null {
  return leapPhase(e) ? { x: e.memory[MEMORY.toX]!, y: e.memory[MEMORY.toY]! } : null;
}

/** How far along its flight a machine at (`x`, `y`) is, from 0 as it leaves the floor to 1 as it lands; 0 if not flying. */
export function flightProgress(e: Enemy, x: number, y: number): number {
  if (leapPhase(e) !== 'flight') return 0;
  const { memory: m } = e;
  const length = dist(m[MEMORY.fromX]!, m[MEMORY.fromY]!, m[MEMORY.toX]!, m[MEMORY.toY]!);
  return length > 0 ? Math.min(1, dist(m[MEMORY.fromX]!, m[MEMORY.fromY]!, x, y) / length) : 1;
}

/**
 * How a machine scanning its foe before a leap is getting on: how far through its scan, from 0 to 1, and where its foe
 * stood this step; null if it isn't scanning.
 */
export function scanOf(e: Enemy): { progress: number; x: number; y: number } | null {
  const { move, memory } = e;
  if (e.dead || move.type !== LEAP_MOVES.scan) return null;
  return {
    progress: move.length > 0 ? Math.min(1, move.seconds / move.length) : 1, x: memory[MEMORY.scanX]!, y: memory[MEMORY.scanY]!,
  };
}

/** Seconds until a machine can leap again; 0 once it can. */
export const leapCooldown = (e: Enemy): number => e.memory[MEMORY.cooldown] ?? 0;

/**
 * The leaping brain: the standard brain, except that while chasing it leaps at its foe from middle range when it can
 * (`LeapSettings`), turning on the spot to face its foe first (`aim`), then scanning it, locking on, crouching, flying
 * and recovering, each following the one before as one movement. A stun breaks a scan or a crouch off, with the wait
 * before the next leap; nothing stops it once it has left the floor. On the hero's side it never leaps.
 */
export const LEAP_BRAIN: EnemyBrain<LeapSettings> = {
  choose(turn) {
    const last = turn.enemy.move.type;
    if (last === LEAP_MOVES.scan && canLock(turn)) return LEAP_MOVES.crouch;
    if (last === LEAP_MOVES.crouch) return LEAP_MOVES.flight;
    if (last === LEAP_MOVES.flight) return LEAP_MOVES.recover;
    if (canLeap(turn)) return facesWithin(turn.enemy, turn.foe!, AIMED) ? LEAP_MOVES.scan : LEAP_MOVES.aim;
    return chooseStandard(turn as EnemyTurn<unknown>);
  },
  keepTime({ enemy: e, memory, dt }) {
    memory[MEMORY.cooldown] = Math.max(0, leapCooldown(e) - dt);
  },
  moves: {
    [LEAP_MOVES.aim]: { start: () => ({ clip: null }), run: aim },
    [LEAP_MOVES.scan]: { start: startScan, run: scan, broken: breakOff },
    [LEAP_MOVES.crouch]: { start: startCrouch, run: crouch, broken: breakOff },
    [LEAP_MOVES.flight]: { start: leaveTheFloor, run: fly, holds: () => true },
    [LEAP_MOVES.recover]: {
      start: ({ settings }) => ({ clip: LEAP_CLIPS.land, length: settings.recover }),
      run: ({ enemy: e, foe }) => foe && face(e, foe.x - e.x, foe.y - e.y),
    },
  } satisfies Record<string, MoveType<LeapSettings>>,
  check: (s) => [
    ...(s.minRange > s.maxRange ? ['leaps from further than it leaps to'] : []),
    ...(s.damage[0] > s.damage[1] ? ['its least damage is over its most'] : []),
    ...(s.windUp <= 0 || s.flight <= 0 ? ['needs a wind-up and a flight'] : []),
    ...(s.scan < 0 ? ['scans for less than no time'] : []),
  ],
};

/**
 * Whether it can leap at its foe now: chasing, off its wait, its foe in its sight at middle range, with open floor for
 * its body where its foe stands and nothing in the way there.
 */
function canLeap(turn: EnemyTurn<LeapSettings>): boolean {
  const { enemy: e, foe, settings, distance, level } = turn;
  if (e.ally || e.mode !== 'chase' || !foe || !turn.sees || turn.rooted || leapCooldown(e) > 0) return false;
  if (distance < settings.minRange || distance > settings.maxRange) return false;
  const { map } = level.level;
  return !isBlocked(map, foe.x, foe.y, e.r) && hasLineOfSight(map, e.x, e.y, foe.x, foe.y, e.r);
}

/** Whether it can lock on to where its foe stands now: open floor for its body there and nothing in the way. */
function canLock({ enemy: e, foe, level }: EnemyTurn<LeapSettings>): boolean {
  const { map } = level.level;
  return !!foe && !isBlocked(map, foe.x, foe.y, e.r) && hasLineOfSight(map, e.x, e.y, foe.x, foe.y, e.r);
}

/**
 * Its wait for the next leap starts as it scans, so a scan it can't lock on at, its foe gone or out of reach behind a
 * wall, isn't tried again at once; landing starts the wait afresh.
 */
function startScan(turn: EnemyTurn<LeapSettings>): MoveStart {
  const { memory, settings } = turn;
  memory[MEMORY.cooldown] = settings.cooldown;
  forgetRun(turn.enemy);
  return { clip: null, length: settings.scan };
}

/** Standing where it is, its eyes on its foe, keeping turned to it. */
function scan(turn: EnemyTurn<LeapSettings>): void {
  const { enemy: e, foe, memory } = turn;
  e.path = null;
  e.moving = false;
  if (!foe) return;
  memory[MEMORY.scanX] = foe.x;
  memory[MEMORY.scanY] = foe.y;
  face(e, foe.x - e.x, foe.y - e.y);
}

/** Standing where it is, it turns to face its foe before it will crouch to leap at them. */
function aim({ enemy: e, foe }: EnemyTurn<LeapSettings>): void {
  e.path = null;
  if (foe) face(e, foe.x - e.x, foe.y - e.y);
}

function startCrouch(turn: EnemyTurn<LeapSettings>): MoveStart {
  const { enemy: e, foe, memory, settings, events } = turn;
  memory[MEMORY.fromX] = e.x;
  memory[MEMORY.fromY] = e.y;
  memory[MEMORY.toX] = foe!.x;
  memory[MEMORY.toY] = foe!.y;
  e.path = null;
  forgetRun(e);
  events.push({
    type: 'Signal', name: LEAP_SIGNALS.crouched, x: foe!.x, y: foe!.y, actorId: e.id, radius: settings.radius,
    seconds: settings.windUp,
  });
  return { clip: LEAP_CLIPS.crouch, length: settings.windUp };
}

/** Crouching, it keeps turned to the spot, and holds its crouch a moment longer if it doesn't face it yet at its end. */
function crouch(turn: EnemyTurn<LeapSettings>, move: Move): void {
  const { enemy: e, dt } = turn;
  const to = leapSpot(e)!;
  face(e, to.x - e.x, to.y - e.y);
  if (move.seconds + dt >= move.length && !facesWithin(e, to, AIMED)) move.length += dt;
}

/** A scan or a crouch broken off, such as by a stun: no leap, and the full wait before the next. */
function breakOff({ enemy: e, memory, settings, events }: AbilityContext<LeapSettings>, move: Move): void {
  memory[MEMORY.cooldown] = settings.cooldown;
  // Nothing is marked on the floor before the lock.
  if (move.type === LEAP_MOVES.scan) return;
  events.push({ type: 'Signal', name: LEAP_SIGNALS.broken, x: memory[MEMORY.toX]!, y: memory[MEMORY.toY]!, actorId: e.id });
}

function leaveTheFloor(turn: EnemyTurn<LeapSettings>): MoveStart {
  const { enemy: e, memory, settings, events } = turn;
  memory[MEMORY.fromX] = e.x;
  memory[MEMORY.fromY] = e.y;
  const to = leapSpot(e)!;
  const d = dist(e.x, e.y, to.x, to.y) || 1;
  events.push({
    type: 'Signal', name: LEAP_SIGNALS.leapt, x: to.x, y: to.y, actorId: e.id, radius: settings.radius,
    seconds: settings.flight, dirX: (to.x - e.x) / d, dirY: (to.y - e.y) / d,
  });
  return { clip: LEAP_CLIPS.flight, length: settings.flight };
}

/** Flying, it goes straight for the spot, over anyone in the way, and lands there as its flight ends. */
function fly(turn: EnemyTurn<LeapSettings>, move: Move): void {
  const { enemy: e, memory, settings, dt } = turn;
  const t = Math.min(1, (move.seconds + dt + EPSILON) / settings.flight);
  e.x = lerp(memory[MEMORY.fromX]!, memory[MEMORY.toX]!, t);
  e.y = lerp(memory[MEMORY.fromY]!, memory[MEMORY.toY]!, t);
  if (t >= 1) land(turn);
}

/** Landing, its blade comes down on everyone on its foe's side within its radius. */
function land(turn: EnemyTurn<LeapSettings>): void {
  const { state, level, enemy: e, memory, settings, events } = turn;
  memory[MEMORY.cooldown] = settings.cooldown;
  const struck = [state.hero, ...level.allies].filter((o) => !o.dead && dist(o.x, o.y, e.x, e.y) <= settings.radius);
  const amount = struck.length > 0 ? enemyDamage(state, e, int(state.rng, settings.damage[0], settings.damage[1])) : 0;
  for (const o of struck) {
    if (o === state.hero) hurtHero(state, amount, events);
    else hurtAlly(state, o as Enemy, amount, events);
  }
  events.push({ type: 'Signal', name: LEAP_SIGNALS.landed, x: e.x, y: e.y, actorId: e.id, radius: settings.radius });
}

function face(e: Enemy, dx: number, dy: number): void {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return;
  e.facingX = lerp(e.facingX, dx / d, TURN);
  e.facingY = lerp(e.facingY, dy / d, TURN);
}
