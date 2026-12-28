import { dist } from '../../../engine/core/math';
import { chance, range } from '../../../engine/core/rng';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { isSolidAt, type TileMap } from '../../../engine/world/tile-map';
import { damageEnemy } from '../rules/combat';
import { currentLevel, type Enemy, type GameState, type Hero, type SimEvent } from '../rules/state';
import { COMBO_SIGNALS, comboStruck, type HitKind, type HitSettings } from './combo';

const DEGREES = Math.PI / 180;

/**
 * The signals sent as U-7 starts a swing, as its blow lands on each machine it hits, and as a blow hits nothing, for
 * the look and sound, each with the hit's `kind`. A swing's signal carries U-7's id (`actorId`), how long its
 * wind-up lasts (`seconds`), until the blow, and how long from the blow until U-7 can swing again (`rest`). A landed
 * blow's signal is at the point it struck, on the machine's edge facing where the blow came from, with the way the
 * blow went (`dirX`, `dirY`, a unit vector) and the machine's id. The swing's and a landed blow's signals say `blade`
 * for a blow of the blade, the slam too when it's brought down with the blade. Each of the three says `spent` for the
 * spent jab, swung uncharged while U-7 is overheated.
 */
export const SWING_SIGNALS = { swung: 'swung', landed: 'swingLanded', missed: 'swingMissed' } as const;

/**
 * A swing under way: which hit it is and its settings, how much bigger its blow looks than its own (`scale`, such as
 * the finisher's power), how long since the press, where it aims, whether its blow has struck and how long after the
 * press it did, and whether it landed.
 */
export interface Swing {
  kind: HitKind;
  hit: HitSettings;
  scale: number;
  seconds: number;
  aimX: number;
  aimY: number;
  struck: boolean;
  struckAt: number;
  landed: boolean;
}

/** A swing of `kind` with `hit`'s settings, starting now, aimed along (`aimX`, `aimY`), its blow looking `scale` times as big. */
export const newSwing = (kind: HitKind, hit: HitSettings, aimX: number, aimY: number, scale = 1): Swing => ({
  kind, hit, scale, seconds: 0, aimX, aimY, struck: false, struckAt: 0, landed: false,
});

/** What a signal of a swing of `hit` adds to say it's the spent jab's. */
export const spentMark = (hit: HitSettings): { spent?: true } => (hit.spent ? { spent: true } : {});

/** Seconds from the start of a swing to its end, `rooted` after its blow. */
export const swingEnd = (hit: HitSettings): number => hit.windUp + hit.rooted;

/** The swing's blow, once its wind-up is over: a slam where it comes down, or a sweep of its arc. */
export function strikeDue(state: GameState, swing: Swing, events: SimEvent[]): void {
  const { hit } = swing;
  if (swing.struck || swing.seconds < hit.windUp) return;
  swing.struck = true;
  swing.struckAt = swing.seconds;
  if (!hit.spent) comboStruck(state);
  if (hit.radius !== undefined) slam(state, swing, hit.radius, events);
  else sweep(state, swing, events);
}

/** A blow hitting every machine in the swing's arc. */
function sweep(state: GameState, swing: Swing, events: SimEvent[]): void {
  const { hero } = state;
  const { hit } = swing;
  let landed = false;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || !inArc(hero, swing.aimX, swing.aimY, e, hit.reach, hit.arc)) continue;
    landed = true;
    landOn(state, swing, e, hero.x, hero.y, events);
  }
  if (landed) swing.landed = true;
  else events.push({ type: 'Signal', name: SWING_SIGNALS.missed, x: hero.x, y: hero.y, kind: swing.kind, ...spentMark(hit) });
}

/**
 * A blow coming down `reach` ahead of U-7's edge, or short of a wall in the way, hitting every machine whose middle is
 * within `radius` of where it lands and in sight of there, any way round, behind U-7 too when it reaches that far; so
 * the dome the look draws there at that radius covers each machine it hits. It always lands, as `slammed`, never as a
 * miss, whether or not it hits a machine.
 */
function slam(state: GameState, swing: Swing, radius: number, events: SimEvent[]): void {
  const { hero } = state;
  const { map } = currentLevel(state).level;
  const { x, y } = furthestOpen(map, hero.x, hero.y, swing.aimX, swing.aimY, hero.r + swing.hit.reach);
  events.push({
    type: 'Signal', name: COMBO_SIGNALS.slammed, x, y, dirX: swing.aimX, dirY: swing.aimY, radius, kind: swing.kind,
    scale: swing.scale,
  });
  for (const e of currentLevel(state).enemies) {
    if (e.dead || dist(x, y, e.x, e.y) > radius || !hasLineOfSight(map, x, y, e.x, e.y)) continue;
    swing.landed = true;
    landOn(state, swing, e, x, y, events);
  }
}

/** Checked this often along the way to where a slam lands, in tiles, for a wall in the way. */
const OPEN_STEP = 0.05;

/** The furthest point along (`dirX`, `dirY`) from (`x`, `y`), up to `distance`, reached over open floor only. */
export function furthestOpen(map: TileMap, x: number, y: number, dirX: number, dirY: number, distance: number): { x: number; y: number } {
  const steps = Math.ceil(distance / OPEN_STEP);
  let open = { x, y };
  for (let k = 1; k <= steps; k++) {
    const along = (distance * k) / steps;
    const at = { x: x + dirX * along, y: y + dirY * along };
    if (isSolidAt(map, at.x, at.y)) break;
    open = at;
  }
  return open;
}

/** A blow from (`fromX`, `fromY`) landing on `e`: its damage and its knock-back away from there. */
function landOn(state: GameState, swing: Swing, e: Enemy, fromX: number, fromY: number, events: SimEvent[]): void {
  const { hero } = state;
  const { hit } = swing;
  const { melee } = state.rules.hero;
  const crit = chance(state.rng, melee.critChance);
  const roll = range(state.rng, hero.damage[0], hero.damage[1]);
  const amount = Math.max(1, Math.round(roll * hit.power * (crit ? melee.critMultiplier : 1)));
  const d = dist(fromX, fromY, e.x, e.y);
  const dirX = d > 0 ? (e.x - fromX) / d : swing.aimX;
  const dirY = d > 0 ? (e.y - fromY) / d : swing.aimY;
  events.push({
    type: 'Signal', name: SWING_SIGNALS.landed, x: e.x - dirX * e.r, y: e.y - dirY * e.r, enemyId: e.id, dirX, dirY,
    kind: swing.kind, ...(hit.blade ? { blade: true } : {}), ...spentMark(hit),
  });
  damageEnemy(state, e, amount, crit, dirX, dirY, hit.knockback, events);
}

/** How far apart two bodies' edges are. */
export const edgeGap = (a: { x: number; y: number; r: number }, b: { x: number; y: number; r: number }): number =>
  Math.max(0, dist(a.x, a.y, b.x, b.y) - a.r - b.r);

/**
 * Whether `e`'s body reaches into an arc `degrees` wide along (`aimX`, `aimY`), within `reach` of the hero's edge: a
 * body touching the hero always does.
 */
export function inArc(hero: Hero, aimX: number, aimY: number, e: Enemy, reach: number, degrees: number): boolean {
  const d = dist(hero.x, hero.y, e.x, e.y);
  if (d <= hero.r + e.r) return true;
  if (d - hero.r - e.r > reach) return false;
  return angleOff(aimX, aimY, e.x - hero.x, e.y - hero.y, d) <= (degrees * DEGREES) / 2 + Math.asin(Math.min(1, e.r / d));
}

/** The angle between the unit direction (`ax`, `ay`) and (`dx`, `dy`), which is `d` long. */
export function angleOff(ax: number, ay: number, dx: number, dy: number, d: number): number {
  return Math.acos(Math.max(-1, Math.min(1, (ax * dx + ay * dy) / d)));
}
