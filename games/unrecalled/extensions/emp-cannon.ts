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
}

/** The cannon's name in U-7's rules' `parts`. */
export const EMP_CANNON = 'empCannon';

/**
 * The signals the cannon sends: as it fires, from U-7, the way it fires (`dirX`, `dirY`), at the machine it aims at
 * (`enemyId`) if any; and as its shot bursts, where, `radius` round.
 */
export const EMP_SIGNALS = { fired: 'empFired', burst: 'empBurst' } as const;

/** A missile in flight, by its own id, flying to (`toX`, `toY`), or to the machine `targetId` while it stands. */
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
}

/** The game time the cannon can fire again, and its missiles in flight. */
export interface EmpCannon {
  readyAt: number;
  missiles: EmpMissile[];
  nextId: number;
}

export const newEmpCannon = (): EmpCannon => ({ readyAt: 0, missiles: [], nextId: 1 });

const cannonOf = (state: GameState): EmpCannon => unrecalled(state).emp;

/** The cannon's settings in a hero's rules, if it has any. */
export const empSettingsOf = (hero: HeroRules): EmpCannonSettings | null =>
  (hero.parts?.[EMP_CANNON] as EmpCannonSettings | undefined) ?? null;

/** The cannon's settings in U-7's rules, if it has any. */
export const empSettings = (state: GameState): EmpCannonSettings | null => empSettingsOf(state.rules.hero);

/** Whether U-7 can fire the EMP at all: it wears the cannon. */
export const canFireEmp = (state: GameState): boolean => wears(state, 'empCannon') && empSettings(state) !== null;

/** Seconds until the cannon can fire again; 0 when it can. */
export const empCooldownLeft = (state: GameState): number => Math.max(0, cannonOf(state).readyAt - state.time);

/** The missiles in flight, of every level. */
export const empMissiles = (state: GameState): readonly EmpMissile[] => cannonOf(state).missiles;

/**
 * Fires the cannon, if U-7 wears it, is up and its cooldown is over: at the machine it aims at, bursting round it at
 * once if it's `near`, or else sending a missile after it; with none in range, a missile straight ahead, to burst
 * `ahead` tiles off. U-7 carries on as it was: firing doesn't turn it or stop a swing. Whether it fired.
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
  events.push({
    type: 'Signal', name: EMP_SIGNALS.fired, x: hero.x, y: hero.y, actorId: hero.id,
    dirX: d > 0 ? (toX - hero.x) / d : ahead.x, dirY: d > 0 ? (toY - hero.y) / d : ahead.y,
    ...(target ? { enemyId: target.id } : {}),
  });
  if (target && edgeGap(hero, target) <= settings.near) {
    burst(state, settings, target.x, target.y, events);
    return true;
  }
  cannon.missiles.push({
    id: cannon.nextId++, levelId: state.levelId, x: hero.x, y: hero.y, prevX: hero.x, prevY: hero.y, toX, toY,
    targetId: target?.id ?? null,
  });
  return true;
}

/**
 * Each step, the missiles in flight on U-7's level fly on, each following its machine while it stands and then to where
 * it was last, and burst on reaching where they fly to, or a wall, where they meet it.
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
    const target = standing(state, m.targetId);
    if (target) {
      m.toX = target.x;
      m.toY = target.y;
    } else m.targetId = null;
    const left = dist(m.x, m.y, m.toX, m.toY);
    const stride = settings.speed * dt;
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
    burst(state, settings, m.x, m.y, events);
  }
}

/** Readies the cannon at once and takes its missiles out of the air, as U-7 started. */
export function resetEmp(state: GameState): void {
  const cannon = cannonOf(state);
  cannon.readyAt = state.time;
  cannon.missiles.length = 0;
}

/**
 * The EMP bursting at (`x`, `y`): every standing machine on U-7's level whose body is within the burst's `radius`,
 * with no wall between it and the burst, is stunned for `stun` seconds, or longer if it already was, and takes `power` times U-7's damage. U-7 never is.
 */
export function burst(state: GameState, settings: EmpCannonSettings, x: number, y: number, events: SimEvent[]): void {
  events.push({ type: 'Signal', name: EMP_SIGNALS.burst, x, y, radius: settings.radius });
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
