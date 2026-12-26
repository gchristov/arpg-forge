import { dist } from '../../../engine/core/math';
import { range } from '../../../engine/core/rng';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { isSolidAt } from '../../../engine/world/tile-map';
import { damageEnemy } from '../rules/combat';
import type { HeroRules } from '../rules/content';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { softLock } from './basic-attack';
import { edgeGap } from './combo-blows';
import { wears } from './parts';
import { steeredWay, unrecalled } from './unrecalled-state';

/**
 * The EMP cannon on U-7's shoulders (`parts.ts`), in tiles and seconds:
 *
 * - `cooldown`: it can fire again this long after it last did.
 * - `range` and `cone`: it aims as the basic attack does, at the nearest machine in sight within `range` of U-7's edge
 *   in a cone `cone` degrees wide ahead (the way the player steers, or else the way U-7 faces), or else the nearest any
 *   way round.
 * - `near`: a machine within this of U-7's edge is too close for the missile to fly, and the shot bursts round it at once.
 * - `speed`: the missile flies this fast, following its machine as it moves.
 * - `ahead`: with no machine to aim at, the missile flies this far ahead and bursts there.
 * - `radius`: the burst reaches every machine whose body is within this of where it bursts.
 * - `stun`: each machine it reaches can't move, turn or attack for this long.
 * - `power`: and takes this many times U-7's damage.
 * - `seismic`: delivered as a seismic strike instead (`EMP_DELIVERIES`), U-7's fist strikes the floor `windUp` seconds
 *   after the press, and the shock runs underground from there at `speed` to where the missile would burst.
 * - `palm`: delivered as a palm blast instead, U-7 turns to where it fires and its bolt leaves the hand `windUp` seconds
 *   after the press, flying as the missile does but at its own `speed`.
 *
 * Either of those stands U-7 still from the press until `followThrough` seconds after its `windUp`, so its clip plays
 * whole, then lets it walk on the way it's still steered.
 */
export interface EmpCannonSettings {
  cooldown: number;
  range: number;
  cone: number;
  near: number;
  speed: number;
  ahead: number;
  radius: number;
  stun: number;
  power: number;
  seismic: EmpCast;
  palm: EmpCast;
}

/** A delivery U-7 casts with its own body: its wind-up, its follow-through after it and how fast its shot flies. */
export interface EmpCast {
  windUp: number;
  followThrough: number;
  speed: number;
}

/**
 * How the EMP is delivered, being tried side by side: `cannon`, a missile from the cannon U-7 wears; `seismic`, a
 * fist driven into the floor sending the shock underground; or `palm`, a bolt fired from U-7's palm. Only the cannon
 * needs a part.
 */
export const EMP_DELIVERIES = ['cannon', 'seismic', 'palm'] as const;
export type EmpDelivery = (typeof EMP_DELIVERIES)[number];

/** The cannon's name in U-7's rules' `parts`. */
export const EMP_CANNON = 'empCannon';

/**
 * The signals the EMP sends, each with its delivery (`kind`): as it fires, from U-7, the way it fires (`dirX`, `dirY`),
 * at the machine it aims at (`enemyId`) if any, and for a seismic strike or a palm blast the `seconds` until the fist
 * strikes or the bolt leaves the hand; as the
 * fist strikes the floor (`struck`), from U-7; and as its shot bursts, where, `radius` round.
 */
export const EMP_SIGNALS = { fired: 'empFired', struck: 'empStruck', burst: 'empBurst' } as const;

/**
 * A missile in flight, a seismic shock running underground or a palm blast's bolt, by its own id and its `delivery`,
 * flying to (`toX`, `toY`), or to the machine `targetId` while it stands, once it sets off in `waitFor` seconds.
 */
export interface EmpMissile {
  id: number;
  levelId: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  toX: number;
  toY: number;
  targetId: number | null;
  delivery: EmpDelivery;
  waitFor: number;
}

/**
 * The game time the EMP can fire again, its missiles in flight, how it's delivered, and the game time U-7 can walk again
 * after casting it (`castUntil`).
 */
export interface EmpCannon {
  readyAt: number;
  missiles: EmpMissile[];
  nextId: number;
  delivery: EmpDelivery;
  castUntil: number;
}

export const newEmpCannon = (): EmpCannon => ({ readyAt: 0, missiles: [], nextId: 1, delivery: 'cannon', castUntil: 0 });

const cannonOf = (state: GameState): EmpCannon => unrecalled(state).emp;

/** The cannon's settings in a hero's rules, if it has any. */
export const empSettingsOf = (hero: HeroRules): EmpCannonSettings | null =>
  (hero.parts?.[EMP_CANNON] as EmpCannonSettings | undefined) ?? null;

/** The cannon's settings in U-7's rules, if it has any. */
export const empSettings = (state: GameState): EmpCannonSettings | null => empSettingsOf(state.rules.hero);

/** How the EMP is delivered now. */
export const empDelivery = (state: GameState): EmpDelivery => cannonOf(state).delivery;

/** Sets how the EMP is delivered, as the arena's switch does. */
export function setEmpDelivery(state: GameState, delivery: EmpDelivery): void {
  cannonOf(state).delivery = delivery;
}

/** Whether U-7 can fire the EMP at all: it wears the cannon, or delivers it another way, which needs none. */
export const canFireEmp = (state: GameState): boolean =>
  (wears(state, 'empCannon') || empDelivery(state) !== 'cannon') && empSettings(state) !== null;

/**
 * Whether U-7 stands casting the EMP, by a seismic strike or a palm blast, until its follow-through is over: it doesn't
 * walk, though the way it's steered is kept for after. A move, such as a dash, or going down ends the cast's hold.
 */
export function castingEmp(state: GameState): boolean {
  const cannon = cannonOf(state);
  if (state.hero.move !== null || state.hero.dead) cannon.castUntil = 0;
  return state.time < cannon.castUntil;
}

/** Seconds until the cannon can fire again; 0 when it can. */
export const empCooldownLeft = (state: GameState): number => Math.max(0, cannonOf(state).readyAt - state.time);

/** The missiles in flight, of every level. */
export const empMissiles = (state: GameState): readonly EmpMissile[] => cannonOf(state).missiles;

/**
 * Fires the EMP, if U-7 can, is up and its cooldown is over: at the machine it aims at, bursting round it at once if
 * it's `near`, or else sending a missile after it; with none in range, a missile straight ahead, to burst `ahead` tiles
 * off. A seismic strike does the same once the fist strikes the floor, `windUp` seconds on, its shock running
 * underground in place of the missile, or erupting under a machine that's near; and a palm blast once its bolt leaves
 * the hand, `windUp` seconds on, flying as the missile does, or bursting round a machine that's near. Firing doesn't stop
 * a swing; the cannon leaves U-7 walking, while a seismic strike or a palm blast stands it still (`castingEmp`), a palm
 * blast turning it to face where it fires. Whether it fired.
 */
export function fireEmp(state: GameState, events: SimEvent[]): boolean {
  const settings = empSettings(state);
  const { hero } = state;
  if (!settings || !canFireEmp(state) || hero.dead || empCooldownLeft(state) > 0) return false;
  const cannon = cannonOf(state);
  cannon.readyAt = state.time + settings.cooldown;
  const ahead = aheadOf(state);
  const target = softLock(state, ahead, settings.range, settings.cone) ?? softLock(state, ahead, settings.range, 360);
  const toX = target ? target.x : hero.x + ahead.x * settings.ahead;
  const toY = target ? target.y : hero.y + ahead.y * settings.ahead;
  const d = dist(hero.x, hero.y, toX, toY);
  const { delivery } = cannon;
  const windUp = delivery === 'cannon' ? 0 : settings[delivery].windUp;
  const dirX = d > 0 ? (toX - hero.x) / d : ahead.x;
  const dirY = d > 0 ? (toY - hero.y) / d : ahead.y;
  if (delivery === 'palm') {
    hero.facingX = dirX;
    hero.facingY = dirY;
  }
  if (delivery !== 'cannon') {
    cannon.castUntil = state.time + windUp + settings[delivery].followThrough;
    hero.moving = false;
  }
  events.push({
    type: 'Signal', name: EMP_SIGNALS.fired, x: hero.x, y: hero.y, actorId: hero.id, kind: delivery, dirX, dirY,
    ...(target ? { enemyId: target.id } : {}),
    ...(windUp > 0 ? { seconds: windUp } : {}),
  });
  const near = target !== null && edgeGap(hero, target) <= settings.near;
  if (near && windUp === 0) {
    burst(state, settings, target.x, target.y, delivery, events);
    return true;
  }
  // A shot for a machine that's near starts at it, so it bursts there as the fist strikes or the bolt leaves the hand.
  const fromX = near ? target.x : hero.x;
  const fromY = near ? target.y : hero.y;
  cannon.missiles.push({
    id: cannon.nextId++, levelId: state.levelId, x: fromX, y: fromY, prevX: fromX, prevY: fromY, toX, toY,
    targetId: target?.id ?? null, delivery, waitFor: windUp,
  });
  return true;
}

/**
 * Each step, the missiles in flight on U-7's level fly on, each following its machine while it stands and then to where
 * it was last, and burst on reaching where they fly to, or a wall, where they meet it; a seismic shock waits for the
 * fist to strike, then runs on underground as a missile flies, and a palm blast's bolt waits to leave the hand.
 */
export function updateEmp(state: GameState, dt: number, events: SimEvent[]): void {
  const settings = empSettings(state);
  const { missiles } = cannonOf(state);
  if (!settings) return;
  const { map } = currentLevel(state).level;
  for (let k = missiles.length - 1; k >= 0; k--) {
    const m = missiles[k]!;
    if (m.levelId !== state.levelId) continue;
    m.prevX = m.x;
    m.prevY = m.y;
    if (m.waitFor > 0) {
      m.waitFor -= dt;
      if (m.waitFor > 1e-9) continue;
      m.waitFor = 0;
      if (m.delivery === 'seismic') {
        events.push({ type: 'Signal', name: EMP_SIGNALS.struck, x: state.hero.x, y: state.hero.y, actorId: state.hero.id, kind: 'seismic' });
      }
    }
    const target = standing(state, m.targetId);
    if (target) {
      m.toX = target.x;
      m.toY = target.y;
    } else m.targetId = null;
    const left = dist(m.x, m.y, m.toX, m.toY);
    const stride = (m.delivery === 'cannon' ? settings.speed : settings[m.delivery].speed) * dt;
    const there = left <= stride;
    const x = there ? m.toX : m.x + ((m.toX - m.x) / left) * stride;
    const y = there ? m.toY : m.y + ((m.toY - m.y) / left) * stride;
    const wall = isSolidAt(map, x, y);
    if (!wall) {
      m.x = x;
      m.y = y;
    }
    if (!there && !wall) continue;
    missiles.splice(k, 1);
    burst(state, settings, m.x, m.y, m.delivery, events);
  }
}

/** Readies the cannon at once, takes its missiles out of the air and ends a cast, as U-7 started. */
export function resetEmp(state: GameState): void {
  const cannon = cannonOf(state);
  cannon.readyAt = state.time;
  cannon.missiles.length = 0;
  cannon.castUntil = 0;
}

/**
 * The EMP bursting at (`x`, `y`), delivered by `delivery`: every standing machine on U-7's level whose body is within the burst's `radius`,
 * with no wall between it and the burst, is stunned for `stun` seconds, or longer if it already was, and takes `power` times U-7's damage. U-7 never is.
 */
export function burst(
  state: GameState, settings: EmpCannonSettings, x: number, y: number, delivery: EmpDelivery, events: SimEvent[],
): void {
  events.push({ type: 'Signal', name: EMP_SIGNALS.burst, x, y, radius: settings.radius, kind: delivery });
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

/** The way the cannon fires before it's aimed at a machine: the way the player steers, or else the way U-7 faces. */
function aheadOf(state: GameState): { x: number; y: number } {
  const { hero } = state;
  const way = steeredWay(state) ?? { x: hero.facingX, y: hero.facingY };
  const length = Math.hypot(way.x, way.y) || 1;
  return { x: way.x / length, y: way.y / length };
}
