import { dist } from '../../../engine/core/math';
import { range } from '../../../engine/core/rng';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { isSolidAt } from '../../../engine/world/tile-map';
import { damageEnemy } from '../rules/combat';
import type { HeroRules } from '../rules/content';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { softLock } from './basic-attack';
import { edgeGap } from './combo-blows';
import { energySettings, refused, spend } from './energy';
import { wears } from './parts';
import { steeredWay, unrecalled } from './unrecalled-state';

/**
 * The palm blast, a part U-7 wears in its core (`parts.ts`): U-7 stands, lifts its open hand, charges it and thrusts
 * it out, firing a bolt that bursts as an EMP, paid for with energy (`energy.ts`). In tiles and seconds:
 *
 * - `range` and `cone`: it aims as the basic attack does, at the nearest machine in sight within `range` of U-7's edge
 *   in a cone `cone` degrees wide ahead (the way the player steers, or else the way U-7 faces), or else the nearest any
 *   way round.
 * - `windUp`: the bolt leaves the hand this long after the press.
 * - `followThrough`: U-7 stands from the press until this long after the bolt leaves, so its cast plays whole, then
 *   walks on the way it's still steered.
 * - `near`: a machine within this of U-7's edge is too close for the bolt to fly, and it bursts round it as it leaves.
 * - `speed`: the bolt flies this fast, following its machine as it moves.
 * - `ahead`: with no machine to aim at, the bolt flies this far ahead and bursts there.
 * - `radius`: the burst reaches every machine whose body is within this of where it bursts.
 * - `stun`: each machine it reaches can't move, turn or attack for this long.
 * - `power`: and takes this many times U-7's damage.
 */
export interface PalmBlastSettings {
  range: number;
  cone: number;
  windUp: number;
  followThrough: number;
  near: number;
  speed: number;
  ahead: number;
  radius: number;
  stun: number;
  power: number;
}

/** The palm blast's name as a part, and in U-7's rules' `parts`. */
export const PALM_BLAST = 'palmBlast';

/**
 * The signals the palm blast sends: as it's cast (`cast`), from U-7, the way it fires (`dirX`, `dirY`), at the machine
 * it aims at (`enemyId`) if any, and the `seconds` until the bolt leaves the hand; and as its bolt bursts (`burst`),
 * where, `radius` round.
 */
export const PALM_BLAST_SIGNALS = { cast: 'palmBlastCast', burst: 'palmBlastBurst' } as const;

/**
 * A bolt, by its own id, flying to (`toX`, `toY`), or to the machine `targetId` while it stands, once it leaves the
 * hand in `waitFor` seconds.
 */
export interface PalmBolt {
  id: number;
  levelId: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  toX: number;
  toY: number;
  targetId: number | null;
  waitFor: number;
}

/** The palm blast's bolts in flight, and the game time U-7 can walk again (`castUntil`). */
export interface PalmBlast {
  bolts: PalmBolt[];
  nextId: number;
  castUntil: number;
}

export const newPalmBlast = (): PalmBlast => ({ bolts: [], nextId: 1, castUntil: 0 });

const blastOf = (state: GameState): PalmBlast => unrecalled(state).palmBlast;

/** The palm blast's settings in a hero's rules, if it has any. */
export const palmBlastSettingsOf = (hero: HeroRules): PalmBlastSettings | null =>
  (hero.parts?.[PALM_BLAST] as PalmBlastSettings | undefined) ?? null;

/** The palm blast's settings in U-7's rules, if it has any. */
export const palmBlastSettings = (state: GameState): PalmBlastSettings | null => palmBlastSettingsOf(state.rules.hero);

/** Whether U-7 can cast the palm blast at all: it wears it, and its rules have it. */
export const canPalmBlast = (state: GameState): boolean => wears(state, PALM_BLAST) && palmBlastSettings(state) !== null;

/**
 * Whether U-7 stands casting the palm blast, until its follow-through is over: it doesn't walk, though the way it's
 * steered is kept for after. A move, such as a dash, or going down ends the cast's hold.
 */
/** Seconds left of the cast under way, or 0 with none. */
export const palmBlastCastLeft = (state: GameState): number => (castingPalmBlast(state) ? blastOf(state).castUntil - state.time : 0);

export function castingPalmBlast(state: GameState): boolean {
  const blast = blastOf(state);
  if (state.hero.move !== null || state.hero.dead) blast.castUntil = 0;
  return state.time < blast.castUntil;
}

/** What the palm blast costs in energy; nothing without energy in U-7's rules. */
export const palmBlastCost = (state: GameState): number => energySettings(state)?.palmBlast ?? 0;

/** The bolts in flight or still in the hand, of every level. */
export const palmBolts = (state: GameState): readonly PalmBolt[] => blastOf(state).bolts;

/**
 * Casts the palm blast, if U-7 can, is up, isn't casting it already (so a double tap casts once) and pays its energy,
 * which it can't while overheated (a press it can't pay for is `refused`, for the HUD): U-7 turns to face the machine it aims at and stands
 * (`castingPalmBlast`), and `windUp` seconds on the bolt leaves its hand, bursting round the machine at once if it's
 * `near`, or else flying after it; with none in range, straight ahead, to burst `ahead` tiles off. Aimed at a ground
 * point (`at`), it flies there instead, no further than `range` from U-7, and bursts there. Casting doesn't stop a swing.
 * Whether it cast.
 */
export function castPalmBlast(state: GameState, events: SimEvent[], at?: { x: number; y: number }): boolean {
  const settings = palmBlastSettings(state);
  const { hero } = state;
  if (!settings || !canPalmBlast(state) || hero.dead || castingPalmBlast(state)) return false;
  if (!spend(state, palmBlastCost(state), events)) {
    refused(state, PALM_BLAST, events);
    return false;
  }
  const blast = blastOf(state);
  const ahead = aheadOf(state);
  const target = at ? null : (softLock(state, ahead, settings.range, settings.cone) ?? softLock(state, ahead, settings.range, 360));
  const aimed = at ? within(hero, at, settings.range) : null;
  const toX = aimed ? aimed.x : target ? target.x : hero.x + ahead.x * settings.ahead;
  const toY = aimed ? aimed.y : target ? target.y : hero.y + ahead.y * settings.ahead;
  const d = dist(hero.x, hero.y, toX, toY);
  const dirX = d > 0 ? (toX - hero.x) / d : ahead.x;
  const dirY = d > 0 ? (toY - hero.y) / d : ahead.y;
  hero.facingX = dirX;
  hero.facingY = dirY;
  hero.moving = false;
  blast.castUntil = state.time + settings.windUp + settings.followThrough;
  events.push({
    type: 'Signal', name: PALM_BLAST_SIGNALS.cast, x: hero.x, y: hero.y, actorId: hero.id, dirX, dirY,
    seconds: settings.windUp, ...(target ? { enemyId: target.id } : {}),
  });
  // A bolt for a machine that's near starts at it, so it bursts there as it leaves the hand.
  const near = target !== null && edgeGap(hero, target) <= settings.near;
  const fromX = near ? target.x : hero.x;
  const fromY = near ? target.y : hero.y;
  blast.bolts.push({
    id: blast.nextId++, levelId: state.levelId, x: fromX, y: fromY, prevX: fromX, prevY: fromY, toX, toY,
    targetId: target?.id ?? null, waitFor: settings.windUp,
  });
  return true;
}

/**
 * Each step, the bolts on U-7's level leave the hand once their wind-up is over, then fly on, each following its machine
 * while it stands and then to where it was last, and burst on reaching where they fly to, or a wall, where they meet it.
 */
export function updatePalmBlast(state: GameState, dt: number, events: SimEvent[]): void {
  const settings = palmBlastSettings(state);
  const { bolts } = blastOf(state);
  if (!settings) return;
  const { map } = currentLevel(state).level;
  for (let k = bolts.length - 1; k >= 0; k--) {
    const b = bolts[k]!;
    if (b.levelId !== state.levelId) continue;
    b.prevX = b.x;
    b.prevY = b.y;
    if (b.waitFor > 0) {
      b.waitFor -= dt;
      if (b.waitFor > 1e-9) continue;
      b.waitFor = 0;
    }
    const target = standing(state, b.targetId);
    if (target) {
      b.toX = target.x;
      b.toY = target.y;
    } else b.targetId = null;
    const left = dist(b.x, b.y, b.toX, b.toY);
    const stride = settings.speed * dt;
    const there = left <= stride;
    const x = there ? b.toX : b.x + ((b.toX - b.x) / left) * stride;
    const y = there ? b.toY : b.y + ((b.toY - b.y) / left) * stride;
    const wall = isSolidAt(map, x, y);
    if (!wall) {
      b.x = x;
      b.y = y;
    }
    if (!there && !wall) continue;
    bolts.splice(k, 1);
    burst(state, settings, b.x, b.y, events);
  }
}

/** Takes the palm blast's bolts out of the air and ends a cast, as U-7 started. */
export function resetPalmBlast(state: GameState): void {
  const blast = blastOf(state);
  blast.bolts.length = 0;
  blast.castUntil = 0;
}

/**
 * The EMP bursting at (`x`, `y`): every standing machine on U-7's level whose body is within the burst's `radius`, with
 * no wall between it and the burst, is stunned for `stun` seconds, or longer if it already was, and takes `power` times
 * U-7's damage. U-7 never is.
 */
function burst(state: GameState, settings: PalmBlastSettings, x: number, y: number, events: SimEvent[]): void {
  events.push({ type: 'Signal', name: PALM_BLAST_SIGNALS.burst, x, y, radius: settings.radius });
  const { hero } = state;
  const level = currentLevel(state);
  for (const e of level.enemies) {
    if (e.dead || dist(x, y, e.x, e.y) - e.r > settings.radius) continue;
    if (!hasLineOfSight(level.level.map, x, y, e.x, e.y)) continue;
    e.stunnedFor = Math.max(e.stunnedFor, settings.stun);
    const amount = Math.max(1, Math.round(range(state.rng, hero.damage[0], hero.damage[1]) * settings.power));
    const d = dist(x, y, e.x, e.y);
    damageEnemy(state, e, amount, false, d > 0 ? (e.x - x) / d : 0, d > 0 ? (e.y - y) / d : 0, 0, events);
  }
}

const standing = (state: GameState, id: number | null): Enemy | null =>
  id === null ? null : (currentLevel(state).enemies.find((e) => e.id === id && !e.dead) ?? null);

/** `to`, or the point on the way to it `most` from `from` if it's further. */
function within(from: { x: number; y: number }, to: { x: number; y: number }, most: number): { x: number; y: number } {
  const d = dist(from.x, from.y, to.x, to.y);
  if (d <= most) return { x: to.x, y: to.y };
  return { x: from.x + ((to.x - from.x) / d) * most, y: from.y + ((to.y - from.y) / d) * most };
}

/** The way the palm blast fires before it's aimed at a machine: the way the player steers, or else the way U-7 faces. */
function aheadOf(state: GameState): { x: number; y: number } {
  const { hero } = state;
  const way = steeredWay(state) ?? { x: hero.facingX, y: hero.facingY };
  const length = Math.hypot(way.x, way.y) || 1;
  return { x: way.x / length, y: way.y / length };
}
