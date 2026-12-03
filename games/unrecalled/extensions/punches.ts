import { dist } from '../../../engine/core/math';
import { chance, range } from '../../../engine/core/rng';
import { moveBody } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { damageEnemy, findEnemy } from '../rules/combat';
import { standFacing } from '../rules/hero-chase';
import { commandReachesHero, startMove } from '../rules/hero-moves';
import { currentLevel, type Command, type Enemy, type GameState, type Hero, type SimEvent } from '../rules/state';
import { closeInOn, hasTarget, inReach, type WeaponAttack } from '../rules/weapon-attacks';
import { meleeOf } from '../rules/weapons';
import { DASH_MOVE, dashReady } from './dash';
import { steeredWay, unrecalled } from './unrecalled-state';

/**
 * One punch of the combo, in seconds: `startup` from the press to the blow, `active` while it hits whatever is in its
 * arc, and `recovery` after. It hits `power` times a roll of U-7's damage, knocks a machine back `knockback` tiles, and
 * lunges U-7 up to `lunge` tiles forward on the way in. A machine it hits is knocked down for `stagger` seconds, if
 * given; bosses shrug that off.
 */
export interface Punch {
  startup: number;
  active: number;
  recovery: number;
  power: number;
  knockback: number;
  lunge: number;
  stagger?: number;
}

/** The punches of the combo, thrown in this order and then round again. */
export const PUNCH_NAMES = ['jab', 'cross', 'finisher'] as const;
export type PunchName = (typeof PUNCH_NAMES)[number];

/**
 * U-7's bare-handed combo, distances in tiles from its edge to a machine's edge:
 *
 * - `buffer`: a press while a punch hits, or up to this many seconds into its recovery, throws the next one as soon as
 *   it's over.
 * - `resetAfter`: with no punch for this long after the last, or once U-7 is hurt, the combo starts again at the jab.
 * - `aim`: each punch turns U-7 to the nearest machine within `range` and a cone `cone` degrees wide ahead of it: the way
 *   the player steers, or else the way it faces.
 * - `reach` and `arc`: a punch hits every machine within `reach` in an arc `arc` degrees wide ahead of U-7.
 * - `gapCloser`: the jab aims as far as `upTo` too, and at a machine beyond `reach` it lunges up to `lunge` instead.
 * - `charge`: what each hit earns for the EMP.
 */
export interface PunchSettings extends Record<PunchName, Punch> {
  buffer: number;
  resetAfter: number;
  aim: { cone: number; range: number };
  reach: number;
  arc: number;
  gapCloser: { upTo: number; lunge: number };
  charge: number;
}

/** The punches' name, as the bare-handed attack in U-7's rules calls them. */
export const PUNCHES = 'punches';

/**
 * The signal sent as the finisher lands on a machine, for the hit-stop and sound. As each punch is thrown, the signal
 * sent is its name in `PUNCH_NAMES`.
 */
export const FINISHER_LANDED = 'finisherLanded';

/** A punch under way: its time in, where it aims, at which machine, the lunge left, and what's queued after it. */
export interface PunchThrown {
  punch: number;
  seconds: number;
  aimX: number;
  aimY: number;
  targetId: number | null;
  lungeLeft: number;
  lungeSpeed: number;
  buffered: boolean;
  dashQueued: boolean;
  /** The machines it has hit, each only once. */
  hit: number[];
}

/**
 * Where the combo is: the punch thrown next, the seconds since the last one ended, the time U-7 was last hurt as last
 * seen, and the punch under way.
 */
export interface Punches {
  next: number;
  idleFor: number;
  hurtAt: number;
  thrown: PunchThrown | null;
}

export const newPunches = (): Punches => ({ next: 0, idleFor: 0, hurtAt: -Infinity, thrown: null });

/** The lunge covers the last part of the wind-up, this long at most, and the time the punch hits. */
const LUNGE_LEAD_SECONDS = 0.12;
/** A lunge stops this far short of the machine it's aimed at, rather than running into it. */
const LUNGE_STOP_SHORT = 0.15;

const DEGREES = Math.PI / 180;

/** U-7's punch settings while it fights with its fists: when it has nothing in its hand whose attack takes over. */
export function punchSettings(state: GameState): PunchSettings | null {
  return (meleeOf(state).attack?.[PUNCHES] as PunchSettings | undefined) ?? null;
}

const punchesOf = (state: GameState): Punches => unrecalled(state).punches;

const punchOf = (settings: PunchSettings, index: number): Punch => settings[PUNCH_NAMES[index]!];

/** The punch U-7 is throwing, by name, and how far in, if it's throwing one. */
export function punchUnderWay(state: GameState): { name: PunchName; seconds: number; punch: Punch } | null {
  const settings = punchSettings(state);
  const thrown = punchesOf(state).thrown;
  if (!settings || !thrown) return null;
  return { name: PUNCH_NAMES[thrown.punch]!, seconds: thrown.seconds, punch: punchOf(settings, thrown.punch) };
}

/** How far through the finisher's wind-up U-7 is, from 0 to 1, or null when it isn't winding one up. */
export function finisherWindUp(state: GameState): number | null {
  const settings = punchSettings(state);
  const thrown = punchesOf(state).thrown;
  if (!settings || !thrown || PUNCH_NAMES[thrown.punch] !== 'finisher' || thrown.seconds >= settings.finisher.startup) return null;
  return thrown.seconds / settings.finisher.startup;
}

/**
 * The punches as the bare-handed attack: closing in on a machine U-7 was sent to attack, then punching it as each
 * punch is over, or punching the air with no machine near.
 */
export const PUNCH: WeaponAttack<PunchSettings> = {
  act(turn) {
    if (!hasTarget(turn)) return press(turn.state, null, turn.events);
    if (!inReach(turn)) return closeInOn(turn);
    standFacing(turn.state, turn.target);
    press(turn.state, turn.target, turn.events);
  },
};

/**
 * Before a command reaches U-7: whether the punches deal with it instead. With its fists, attacking is a press of a
 * punch; and dashing cancels a punch's wind-up or recovery at once, or waits for it to stop hitting.
 */
export function punchCommand(state: GameState, command: Command, events: SimEvent[]): boolean {
  if (!punchSettings(state)) return false;
  if (command.type === 'attackNearest') {
    if (commandReachesHero(state, command)) press(state, null, events);
    return true;
  }
  const { thrown } = punchesOf(state);
  if (!thrown || command.type !== 'move' || command.name !== DASH_MOVE) return false;
  if (!dashReady(state)) return true;
  if (hitting(punchOf(punchSettings(state)!, thrown.punch), thrown.seconds)) {
    thrown.dashQueued = true;
    return true;
  }
  punchesOf(state).thrown = null;
  return false;
}

/**
 * A press of the punch: throws the combo's next punch, or queues it while one is hitting or early in its recovery.
 * `at` is the machine to punch, or null to aim at the nearest ahead.
 */
export function press(state: GameState, at: Enemy | null, events: SimEvent[]): void {
  const settings = punchSettings(state);
  const { hero } = state;
  if (!settings || hero.dead || hero.move !== null) return;
  hero.interact = null;
  noticeHurt(state);
  const { thrown } = punchesOf(state);
  if (!thrown) return throwPunch(state, settings, at, events);
  const punch = punchOf(settings, thrown.punch);
  if (thrown.seconds >= punch.startup && thrown.seconds <= punch.startup + punch.active + settings.buffer) thrown.buffered = true;
}

/**
 * Each step, before U-7 walks: the punch under way, if any, in place of walking. It lunges and turns U-7 to its
 * machine on the way in, hits every machine in its arc while active, and once over throws a queued punch or dashes.
 * Between punches the combo starts again after `resetAfter`; being hurt starts it again at once. Whether a punch is
 * under way.
 */
export function updatePunches(state: GameState, dt: number, events: SimEvent[]): boolean {
  const punches = punchesOf(state);
  const settings = punchSettings(state);
  const { hero } = state;
  noticeHurt(state);
  if (punches.thrown && (!settings || hero.dead || hero.move !== null)) punches.thrown = null;
  const thrown = punches.thrown;
  if (!thrown || !settings) {
    punches.idleFor += dt;
    if (settings && punches.idleFor > settings.resetAfter) punches.next = 0;
    return false;
  }
  const punch = punchOf(settings, thrown.punch);
  const before = thrown.seconds;
  thrown.seconds += dt;
  const target = findEnemy(state, thrown.targetId);
  if (target && thrown.seconds < punch.startup) aimAt(hero, thrown, target);
  if (thrown.seconds > punch.startup - LUNGE_LEAD_SECONDS) lunge(state, thrown, target, dt);
  if (thrown.seconds > punch.startup && before < punch.startup + punch.active) strike(state, settings, thrown, events);
  if (thrown.dashQueued && thrown.seconds >= punch.startup + punch.active) {
    punches.thrown = null;
    startMove(state, DASH_MOVE, null, events);
    return false;
  }
  if (thrown.seconds < punch.startup + punch.active + punch.recovery) return true;
  punches.thrown = null;
  punches.idleFor = 0;
  if (!thrown.buffered) return false;
  throwPunch(state, settings, findEnemy(state, hero.targetId), events);
  return true;
}

/** Once U-7 has been hurt, the combo starts again at the jab, and a punch queued is dropped. */
function noticeHurt(state: GameState): void {
  const punches = punchesOf(state);
  const { lastHurtAt } = state.hero;
  if (lastHurtAt === punches.hurtAt) return;
  punches.hurtAt = lastHurtAt;
  punches.next = 0;
  if (punches.thrown) punches.thrown.buffered = false;
}

/** Whether a punch `seconds` in is hitting, past its wind-up and not yet recovering. */
const hitting = (punch: Punch, seconds: number): boolean => seconds >= punch.startup && seconds < punch.startup + punch.active;

function throwPunch(state: GameState, settings: PunchSettings, at: Enemy | null, events: SimEvent[]): void {
  const { hero } = state;
  const punches = punchesOf(state);
  const index = punches.next;
  const punch = punchOf(settings, index);
  const ahead = aheadOf(state);
  const opening = index === 0;
  const aimRange = opening ? Math.max(settings.aim.range, settings.gapCloser.upTo) : settings.aim.range;
  const target = at ?? softLock(state, ahead, aimRange, settings.aim.cone);
  const gap = target ? edgeGap(hero, target) : Infinity;
  let lungeLeft = opening && target && gap > settings.reach ? Math.max(punch.lunge, settings.gapCloser.lunge) : punch.lunge;
  if (target) lungeLeft = Math.min(lungeLeft, Math.max(0, gap - LUNGE_STOP_SHORT));
  const lungeSeconds = Math.min(punch.startup, LUNGE_LEAD_SECONDS) + punch.active;
  const thrown: PunchThrown = {
    punch: index, seconds: 0, aimX: ahead.x, aimY: ahead.y, targetId: target?.id ?? null,
    lungeLeft, lungeSpeed: lungeSeconds > 0 ? lungeLeft / lungeSeconds : Infinity, buffered: false, dashQueued: false, hit: [],
  };
  if (target) aimAt(hero, thrown, target);
  hero.facingX = thrown.aimX;
  hero.facingY = thrown.aimY;
  hero.path = null;
  hero.moving = false;
  punches.thrown = thrown;
  punches.next = (index + 1) % PUNCH_NAMES.length;
  events.push({ type: 'Signal', name: PUNCH_NAMES[index]!, x: hero.x, y: hero.y, ...(target ? { enemyId: target.id } : {}) });
}

/** The way a punch goes before it's aimed at a machine: the way the player steers, or else the way U-7 faces. */
function aheadOf(state: GameState): { x: number; y: number } {
  const { hero } = state;
  const way = steeredWay(state) ?? { x: hero.facingX, y: hero.facingY };
  const length = Math.hypot(way.x, way.y) || 1;
  return { x: way.x / length, y: way.y / length };
}

function aimAt(hero: Hero, thrown: PunchThrown, target: Enemy): void {
  const d = dist(hero.x, hero.y, target.x, target.y);
  if (d === 0) return;
  thrown.aimX = (target.x - hero.x) / d;
  thrown.aimY = (target.y - hero.y) / d;
  hero.facingX = thrown.aimX;
  hero.facingY = thrown.aimY;
}

/** U-7 lunges on for this step along its aim, stopping short of the machine it's aimed at. */
function lunge(state: GameState, thrown: PunchThrown, target: Enemy | null, dt: number): void {
  if (thrown.lungeLeft <= 0) return;
  const { hero } = state;
  let stride = Math.min(thrown.lungeLeft, thrown.lungeSpeed * dt);
  if (target) stride = Math.min(stride, Math.max(0, edgeGap(hero, target) - LUNGE_STOP_SHORT));
  thrown.lungeLeft = stride > 0 ? thrown.lungeLeft - stride : 0;
  moveBody(currentLevel(state).level.map, hero, thrown.aimX * stride, thrown.aimY * stride);
}

/** The punch hits every machine in its arc it hasn't hit yet. */
function strike(state: GameState, settings: PunchSettings, thrown: PunchThrown, events: SimEvent[]): void {
  const { hero } = state;
  const punch = punchOf(settings, thrown.punch);
  const melee = meleeOf(state);
  let landed = false;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || thrown.hit.includes(e.id) || !inArc(hero, thrown.aimX, thrown.aimY, e, settings.reach, settings.arc)) continue;
    thrown.hit.push(e.id);
    landed = true;
    const crit = chance(state.rng, melee.critChance);
    const roll = range(state.rng, hero.damage[0], hero.damage[1]) + hero.bonusDamage;
    const amount = Math.max(1, Math.round(roll * punch.power * (crit ? melee.critMultiplier : 1)));
    const d = dist(hero.x, hero.y, e.x, e.y) || 1;
    hero.resource = Math.min(hero.maxResource, hero.resource + settings.charge);
    if (punch.stagger && !state.rules.enemies[e.kind]?.boss) e.stunnedFor = Math.max(e.stunnedFor, punch.stagger);
    damageEnemy(state, e, amount, crit, (e.x - hero.x) / d, (e.y - hero.y) / d, punch.knockback, events);
  }
  if (landed && PUNCH_NAMES[thrown.punch] === 'finisher') events.push({ type: 'Signal', name: FINISHER_LANDED, x: hero.x, y: hero.y });
}

/** How far apart two bodies' edges are. */
const edgeGap = (a: { x: number; y: number; r: number }, b: { x: number; y: number; r: number }): number =>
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

/** The nearest living machine in sight within `range` of U-7's edge and a cone `degrees` wide along `ahead`. */
export function softLock(state: GameState, ahead: { x: number; y: number }, range: number, degrees: number): Enemy | null {
  const { hero } = state;
  const { map } = currentLevel(state).level;
  let best: Enemy | null = null;
  let bestGap = Infinity;
  for (const e of currentLevel(state).enemies) {
    if (e.dead) continue;
    const gap = edgeGap(hero, e);
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (gap > range || gap >= bestGap) continue;
    if (d > 0 && angleOff(ahead.x, ahead.y, e.x - hero.x, e.y - hero.y, d) > (degrees * DEGREES) / 2) continue;
    if (!hasLineOfSight(map, hero.x, hero.y, e.x, e.y)) continue;
    best = e;
    bestGap = gap;
  }
  return best;
}

/** The angle between the unit direction (`ax`, `ay`) and (`dx`, `dy`), which is `d` long. */
function angleOff(ax: number, ay: number, dx: number, dy: number, d: number): number {
  return Math.acos(Math.max(-1, Math.min(1, (ax * dx + ay * dy) / d)));
}
