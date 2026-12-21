import { dist } from '../../../engine/core/math';
import { chance, range } from '../../../engine/core/rng';
import { moveBody } from '../../../engine/world/collision';
import { damageEnemy } from '../rules/combat';
import { currentLevel, type Enemy, type GameState, type Hero, type SimEvent } from '../rules/state';
import { meleeOf } from '../rules/weapons';
import { COMBO_SIGNALS, comboStruck, type HitKind, type HitSettings } from './combo';

const DEGREES = Math.PI / 180;

/**
 * The signals sent as U-7 starts a swing, as its blow lands on each machine it hits, and as a blow hits nothing, for
 * the look and sound, each with the hit's `kind`. A swing's signal carries U-7's id (`actorId`) and how long its
 * wind-up lasts (`seconds`), until the blow. A landed blow's signal is at the point it struck, on the machine's edge
 * facing where the blow came from, with the way the blow went (`dirX`, `dirY`, a unit vector) and the machine's id.
 */
export const SWING_SIGNALS = { swung: 'swung', landed: 'swingLanded', missed: 'swingMissed' } as const;

/**
 * A swing under way: which hit it is and its settings, how long since the press, where it aims, how many of its blows
 * have struck, how long after the press the first did, whether any landed and whether its last blow is over; and for a
 * lunge, how far it has gone and the machines it has cut.
 */
export interface Swing {
  kind: HitKind;
  hit: HitSettings;
  seconds: number;
  aimX: number;
  aimY: number;
  blows: number;
  struck: boolean;
  struckAt: number;
  landed: boolean;
  done: boolean;
  travelled: number;
  cut: number[];
}

/** A swing of `kind` with `hit`'s settings, starting now, aimed along (`aimX`, `aimY`). */
export const newSwing = (kind: HitKind, hit: HitSettings, aimX: number, aimY: number): Swing => ({
  kind, hit, seconds: 0, aimX, aimY, blows: 0, struck: false, struckAt: 0, landed: false, done: false, travelled: 0, cut: [],
});

/** Seconds from the start of a swing to its last blow: its wind-up, then its further blows or its lunge. */
export function lastBlowAt(hit: HitSettings): number {
  const after = hit.hitTimes?.[hit.hitTimes.length - 1] ?? 0;
  const lunge = hit.lunge ? hit.lunge.distance / hit.lunge.speed : 0;
  return hit.windUp + after + lunge;
}

/** Seconds from the start of a swing to its end, `rooted` after its last blow. */
export const swingEnd = (hit: HitSettings): number => lastBlowAt(hit) + hit.rooted;

/**
 * The swing's blows due by now, `dt` seconds into this step: each at its time, or a lunge carrying U-7 along and
 * cutting what it passes.
 */
export function strikeDue(state: GameState, swing: Swing, dt: number, events: SimEvent[]): void {
  const { hit } = swing;
  if (hit.lunge) {
    if (swing.seconds >= hit.windUp && !swing.done) lungeOn(state, swing, hit.lunge, dt, events);
    return;
  }
  const blows = 1 + (hit.hitTimes?.length ?? 0);
  while (swing.blows < blows && swing.seconds >= blowAt(hit, swing.blows)) {
    firstBlow(state, swing);
    swing.blows += 1;
    if (hit.radius !== undefined) slam(state, swing, hit.radius, events);
    else sweep(state, swing, events);
    swing.done = swing.blows === blows;
  }
}

const blowAt = (hit: HitSettings, blow: number): number => hit.windUp + (blow === 0 ? 0 : hit.hitTimes![blow - 1]!);

function firstBlow(state: GameState, swing: Swing): void {
  if (swing.struck) return;
  swing.struck = true;
  swing.struckAt = swing.seconds;
  comboStruck(state);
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
  else events.push({ type: 'Signal', name: SWING_SIGNALS.missed, x: hero.x, y: hero.y, kind: swing.kind });
}

/** A blow coming down `reach` ahead of U-7's edge, hitting every machine within `radius` of where it lands. */
function slam(state: GameState, swing: Swing, radius: number, events: SimEvent[]): void {
  const { hero } = state;
  const ahead = hero.r + swing.hit.reach;
  const x = hero.x + swing.aimX * ahead;
  const y = hero.y + swing.aimY * ahead;
  events.push({ type: 'Signal', name: COMBO_SIGNALS.slammed, x, y, dirX: swing.aimX, dirY: swing.aimY, kind: swing.kind });
  let landed = false;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || dist(x, y, e.x, e.y) > radius + e.r) continue;
    landed = true;
    landOn(state, swing, e, x, y, events);
  }
  if (landed) swing.landed = true;
  else events.push({ type: 'Signal', name: SWING_SIGNALS.missed, x, y, kind: swing.kind });
}

/** One step of a lunge: U-7 carried along its aim, cutting each machine it comes up to once, until it has gone its distance or meets a wall. */
function lungeOn(
  state: GameState, swing: Swing, lunge: NonNullable<HitSettings['lunge']>, dt: number, events: SimEvent[],
): void {
  const { hero } = state;
  firstBlow(state, swing);
  const step = Math.min(lunge.speed * dt, lunge.distance - swing.travelled);
  const { x, y } = hero;
  moveBody(currentLevel(state).level.map, hero, swing.aimX * step, swing.aimY * step);
  swing.travelled += step;
  // Held up by a wall: it goes no further.
  if (dist(x, y, hero.x, hero.y) < step / 2) swing.travelled = lunge.distance;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || swing.cut.includes(e.id) || !inArc(hero, swing.aimX, swing.aimY, e, lunge.width, 180)) continue;
    swing.cut.push(e.id);
    swing.landed = true;
    landOn(state, swing, e, hero.x, hero.y, events);
  }
  if (swing.travelled < lunge.distance - 1e-9) return;
  swing.done = true;
  if (!swing.landed) events.push({ type: 'Signal', name: SWING_SIGNALS.missed, x: hero.x, y: hero.y, kind: swing.kind });
}

/** A blow from (`fromX`, `fromY`) landing on `e`: its damage, its knock-back away from there and the charge it earns. */
function landOn(state: GameState, swing: Swing, e: Enemy, fromX: number, fromY: number, events: SimEvent[]): void {
  const { hero } = state;
  const { hit } = swing;
  const melee = meleeOf(state);
  const crit = chance(state.rng, melee.critChance);
  const roll = range(state.rng, hero.damage[0], hero.damage[1]) + hero.bonusDamage;
  const amount = Math.max(1, Math.round(roll * hit.power * (crit ? melee.critMultiplier : 1)));
  const d = dist(fromX, fromY, e.x, e.y);
  const dirX = d > 0 ? (e.x - fromX) / d : swing.aimX;
  const dirY = d > 0 ? (e.y - fromY) / d : swing.aimY;
  hero.resource = Math.min(hero.maxResource, hero.resource + hit.charge);
  events.push({
    type: 'Signal', name: SWING_SIGNALS.landed, x: e.x - dirX * e.r, y: e.y - dirY * e.r, enemyId: e.id, dirX, dirY,
    kind: swing.kind,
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
