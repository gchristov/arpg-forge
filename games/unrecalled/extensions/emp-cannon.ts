import { dist } from '../../../engine/core/math';
import { range } from '../../../engine/core/rng';
import { damageEnemy } from '../rules/combat';
import { currentLevel, type GameState, type SimEvent } from '../rules/state';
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
 * - `ahead`: with no machine to aim at, the shot bursts this far ahead.
 * - `radius`: the burst reaches every machine whose body is within this of where it bursts.
 * - `power`: each machine it reaches takes this many times U-7's damage.
 */
export interface EmpCannonSettings {
  cooldown: number;
  range: number;
  cone: number;
  ahead: number;
  radius: number;
  power: number;
}

/** The cannon's name in U-7's rules' `parts`. */
export const EMP_CANNON = 'empCannon';

/**
 * The signals the cannon sends: as it fires, from U-7, the way it fires (`dirX`, `dirY`), at the machine it aims at
 * (`enemyId`) if any; and as its shot bursts, where, `radius` round.
 */
export const EMP_SIGNALS = { fired: 'empFired', burst: 'empBurst' } as const;

/** The game time the cannon can fire again. */
export interface EmpCannon {
  readyAt: number;
}

export const newEmpCannon = (): EmpCannon => ({ readyAt: 0 });

const cannonOf = (state: GameState): EmpCannon => unrecalled(state).emp;

/** The cannon's settings in U-7's rules, if it has any. */
export const empSettings = (state: GameState): EmpCannonSettings | null =>
  (state.rules.hero.parts?.[EMP_CANNON] as EmpCannonSettings | undefined) ?? null;

/** Whether U-7 can fire the EMP at all: it wears the cannon. */
export const canFireEmp = (state: GameState): boolean => wears(state, 'empCannon') && empSettings(state) !== null;

/** Seconds until the cannon can fire again; 0 when it can. */
export const empCooldownLeft = (state: GameState): number => Math.max(0, cannonOf(state).readyAt - state.time);

/**
 * Fires the cannon, if U-7 wears it, stands and its cooldown is over: bursting round the machine it aims at, or with
 * none in range, `ahead` tiles straight ahead. U-7 carries on as it was: firing doesn't turn it or stop a swing.
 * Whether it fired.
 */
export function fireEmp(state: GameState, events: SimEvent[]): boolean {
  const settings = empSettings(state);
  const { hero } = state;
  if (!settings || !canFireEmp(state) || hero.dead || empCooldownLeft(state) > 0) return false;
  cannonOf(state).readyAt = state.time + settings.cooldown;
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
  burst(state, settings, toX, toY, events);
  return true;
}

/**
 * The EMP bursting at (`x`, `y`): every standing machine on U-7's level whose body is within the burst's `radius`
 * takes `power` times U-7's damage. U-7 never does.
 */
export function burst(state: GameState, settings: EmpCannonSettings, x: number, y: number, events: SimEvent[]): void {
  events.push({ type: 'Signal', name: EMP_SIGNALS.burst, x, y, radius: settings.radius });
  const { hero } = state;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || dist(x, y, e.x, e.y) - e.r > settings.radius) continue;
    const amount = Math.max(1, Math.round(range(state.rng, hero.damage[0], hero.damage[1]) * settings.power));
    const d = dist(x, y, e.x, e.y);
    damageEnemy(state, e, amount, false, d > 0 ? (e.x - x) / d : 0, d > 0 ? (e.y - y) / d : 0, 0, events);
  }
}

/** The way the cannon fires before it's aimed at a machine: the way the player steers, or else the way U-7 faces. */
function aheadOf(state: GameState): { x: number; y: number } {
  const { hero } = state;
  const way = steeredWay(state) ?? { x: hero.facingX, y: hero.facingY };
  const length = Math.hypot(way.x, way.y) || 1;
  return { x: way.x / length, y: way.y / length };
}
