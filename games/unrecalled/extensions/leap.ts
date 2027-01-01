import { dist, lerp } from '../../../engine/core/math';
import { int } from '../../../engine/core/rng';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { hurtAlly, hurtHero } from '../rules/combat';
import { enemyDamage } from '../rules/enemy-strength';
import { fight, followingThrough, forgetRun, goHome, keepTime, notice, sense, type EnemyBrain, type EnemyTurn } from '../rules/enemy-brain';
import type { Enemy } from '../rules/state';

/**
 * A machine that leaps onto its foe from middle range, as its brain (`LEAP_BRAIN`, named `leap` in its kind's `brain`),
 * fighting by the standard brain otherwise. In tiles and seconds:
 *
 * - `minRange` and `maxRange`: it leaps at a foe in its sight this far away, centre to centre, once `cooldown` has
 *   passed since it last landed.
 * - `windUp`: it crouches this long first, the spot it will land on fixed as it starts: where its foe stood then.
 * - `flight`: it flies to that spot along an arc in this long.
 * - `damage` and `radius`: landing, it hurts everyone on its foe's side standing within `radius` of the spot, each by
 *   the same roll from `damage`, grown by its strength as a blow is.
 * - `recover`: it stands this long after landing before fighting on.
 */
export interface LeapSettings {
  minRange: number;
  maxRange: number;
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
 * as it crouches (`crouched`, `seconds` until it leaves the floor), as it leaves the floor (`leapt`, `seconds` until
 * it lands, the way it flies in `dirX` and `dirY`), as it lands (`landed`), and when a crouch is broken off, such as by
 * a stun (`broken`).
 */
export const LEAP_SIGNALS = { crouched: 'leapCrouched', leapt: 'leapt', landed: 'leapLanded', broken: 'leapBroken' } as const;

/** Where a machine is in a leap, kept in its memory. */
export type LeapPhase = 'crouch' | 'flight' | 'recover';

const PHASES: readonly LeapPhase[] = ['crouch', 'flight', 'recover'];
/** What a leaping machine keeps in its memory: its phase (by its place in `PHASES`, plus 1; 0 for none), how long it's been in it, where it left from and where it lands, and how long until it can leap again. */
const MEMORY = {
  phase: 'leapPhase', seconds: 'leapSeconds', fromX: 'leapFromX', fromY: 'leapFromY', toX: 'leapToX', toY: 'leapToY',
  cooldown: 'leapCooldown',
} as const;
/** How quickly it turns to face the spot as it crouches, and its foe as it recovers: the share of the way each step. */
const TURN = 0.15;
/** A phase is over once this little of it is left, so steps adding up short of it in floating point don't run one over. */
const EPSILON = 1e-6;
/**
 * How nearly it must face its foe to start a leap, and the spot to leave the floor: the cosine of 10°. Turned further
 * off, it stops and turns on the spot first, so its crouch plays out in full, facing where it lands, the same length
 * every time, and it never leaps one way while looking another.
 */
const AIMED = Math.cos(Math.PI / 18);

/** Where a machine is in a leap, or null if it isn't leaping. */
export function leapPhase(e: Enemy): LeapPhase | null {
  return PHASES[(e.memory[MEMORY.phase] ?? 0) - 1] ?? null;
}

/** Seconds a machine has been crouching for its leap, or 0 if it isn't crouching. */
export const crouchedFor = (e: Enemy): number => (leapPhase(e) === 'crouch' ? e.memory[MEMORY.seconds] ?? 0 : 0);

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

/** Seconds until a machine can leap again; 0 once it can. */
export const leapCooldown = (e: Enemy): number => e.memory[MEMORY.cooldown] ?? 0;

/**
 * The leaping brain: the standard brain, except that while chasing it leaps at its foe from middle range when it can
 * (`LeapSettings`), crouching, flying and recovering in turn, doing nothing else meanwhile. A stun breaks a crouch off,
 * as it does a wind-up, with the wait before the next leap; nothing stops it once it has left the floor. On the hero's
 * side it never leaps.
 */
export const LEAP_BRAIN: EnemyBrain<LeapSettings> = {
  update(turn) {
    const { enemy: e, memory, dt } = turn;
    memory[MEMORY.cooldown] = Math.max(0, leapCooldown(e) - dt);
    const phase = leapPhase(e);
    const standing = keepTime(turn);
    if (phase === 'flight') return fly(turn);
    if (!standing) {
      if (phase === 'crouch') breakOff(turn);
      return;
    }
    sense(turn);
    if (phase === 'crouch') return crouch(turn);
    if (phase === 'recover') return recover(turn);
    if (e.mode === 'idle' && e.hunting && !turn.state.hero.dead) e.mode = 'chase';
    if (e.mode === 'idle') return notice(turn);
    if (e.mode === 'return') return goHome(turn);
    if (canLeap(turn)) return facing(e, turn.foe!, AIMED) ? startLeap(turn) : turnTo(turn, turn.foe!);
    fight(turn);
  },
  check: (s) => [
    ...(s.minRange > s.maxRange ? ['leaps from further than it leaps to'] : []),
    ...(s.damage[0] > s.damage[1] ? ['its least damage is over its most'] : []),
    ...(s.windUp <= 0 || s.flight <= 0 ? ['needs a wind-up and a flight'] : []),
  ],
};

function setPhase(memory: Record<string, number>, phase: LeapPhase | null): void {
  memory[MEMORY.phase] = phase === null ? 0 : PHASES.indexOf(phase) + 1;
  memory[MEMORY.seconds] = 0;
}

/**
 * Whether it can leap at its foe now: off its wait, not winding up or following through a blow, its foe in its sight at middle range, with
 * open floor for its body where its foe stands and nothing in the way there.
 */
function canLeap(turn: EnemyTurn<LeapSettings>): boolean {
  const { enemy: e, foe, settings, distance, level } = turn;
  if (e.ally || !foe || !turn.sees || turn.rooted || e.windUp >= 0 || followingThrough(e) || leapCooldown(e) > 0) return false;
  if (distance < settings.minRange || distance > settings.maxRange) return false;
  const { map } = level.level;
  return !isBlocked(map, foe.x, foe.y, e.r) && hasLineOfSight(map, e.x, e.y, foe.x, foe.y, e.r);
}

function startLeap(turn: EnemyTurn<LeapSettings>): void {
  const { enemy: e, foe, memory, settings, events } = turn;
  setPhase(memory, 'crouch');
  memory[MEMORY.fromX] = e.x;
  memory[MEMORY.fromY] = e.y;
  memory[MEMORY.toX] = foe!.x;
  memory[MEMORY.toY] = foe!.y;
  // It stops dead to crouch: still walking, its steps would cut the crouch short.
  e.moving = false;
  e.path = null;
  e.windUp = -1;
  forgetRun(e);
  events.push({
    type: 'Signal', name: LEAP_SIGNALS.crouched, x: foe!.x, y: foe!.y, actorId: e.id, radius: settings.radius,
    seconds: settings.windUp,
  });
}

/** Crouching, it turns to the spot, then leaves the floor, once it has crouched its time and faces the spot. */
function crouch(turn: EnemyTurn<LeapSettings>): void {
  const { enemy: e, memory, settings, dt, events } = turn;
  const to = leapSpot(e)!;
  e.moving = false;
  face(e, to.x - e.x, to.y - e.y);
  memory[MEMORY.seconds]! += dt;
  if (memory[MEMORY.seconds]! < settings.windUp - EPSILON || !facing(e, to, AIMED)) return;
  setPhase(memory, 'flight');
  memory[MEMORY.fromX] = e.x;
  memory[MEMORY.fromY] = e.y;
  const d = dist(e.x, e.y, to.x, to.y) || 1;
  events.push({
    type: 'Signal', name: LEAP_SIGNALS.leapt, x: to.x, y: to.y, actorId: e.id, radius: settings.radius,
    seconds: settings.flight, dirX: (to.x - e.x) / d, dirY: (to.y - e.y) / d,
  });
}

/** Flying, it goes straight for the spot, over anyone in the way, and lands there. */
function fly(turn: EnemyTurn<LeapSettings>): void {
  const { enemy: e, memory, settings, dt } = turn;
  e.moving = false;
  memory[MEMORY.seconds]! += dt;
  const t = Math.min(1, (memory[MEMORY.seconds]! + EPSILON) / settings.flight);
  e.x = lerp(memory[MEMORY.fromX]!, memory[MEMORY.toX]!, t);
  e.y = lerp(memory[MEMORY.fromY]!, memory[MEMORY.toY]!, t);
  if (t >= 1) land(turn);
}

/** Landing, its blade comes down on everyone on its foe's side within its radius. */
function land(turn: EnemyTurn<LeapSettings>): void {
  const { state, level, enemy: e, memory, settings, events } = turn;
  setPhase(memory, 'recover');
  memory[MEMORY.cooldown] = settings.cooldown;
  const struck = [state.hero, ...level.allies].filter((o) => !o.dead && dist(o.x, o.y, e.x, e.y) <= settings.radius);
  const amount = struck.length > 0 ? enemyDamage(state, e, int(state.rng, settings.damage[0], settings.damage[1])) : 0;
  for (const o of struck) {
    if (o === state.hero) hurtHero(state, amount, events);
    else hurtAlly(state, o as Enemy, amount, events);
  }
  events.push({ type: 'Signal', name: LEAP_SIGNALS.landed, x: e.x, y: e.y, actorId: e.id, radius: settings.radius });
}

/** Recovering, it only turns slowly to its foe, then fights on. */
function recover(turn: EnemyTurn<LeapSettings>): void {
  const { enemy: e, foe, memory, settings, dt } = turn;
  if (foe) face(e, foe.x - e.x, foe.y - e.y);
  memory[MEMORY.seconds]! += dt;
  if (memory[MEMORY.seconds]! >= settings.recover - EPSILON) setPhase(memory, null);
}

/** A crouch broken off, such as by a stun: no leap, and the full wait before the next. */
function breakOff(turn: EnemyTurn<LeapSettings>): void {
  const { enemy: e, memory, settings, events } = turn;
  const to = leapSpot(e)!;
  setPhase(memory, null);
  memory[MEMORY.cooldown] = settings.cooldown;
  events.push({ type: 'Signal', name: LEAP_SIGNALS.broken, x: to.x, y: to.y, actorId: e.id });
}

/** Standing where it is, it turns to face `to` before it will leap at it. */
function turnTo(turn: EnemyTurn<LeapSettings>, to: { x: number; y: number }): void {
  const { enemy: e } = turn;
  e.moving = false;
  e.path = null;
  face(e, to.x - e.x, to.y - e.y);
}

/** Whether it faces `to` to within the angle whose cosine is `within`. */
function facing(e: Enemy, to: { x: number; y: number }, within: number): boolean {
  const d = Math.hypot(to.x - e.x, to.y - e.y) * (Math.hypot(e.facingX, e.facingY) || 1);
  return d < 1e-6 || ((to.x - e.x) * e.facingX + (to.y - e.y) * e.facingY) / d >= within;
}

function face(e: Enemy, dx: number, dy: number): void {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return;
  e.facingX = lerp(e.facingX, dx / d, TURN);
  e.facingY = lerp(e.facingY, dy / d, TURN);
}
