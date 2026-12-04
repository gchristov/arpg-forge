import { dist } from '../../../engine/core/math';
import { chance, range } from '../../../engine/core/rng';
import { moveBody } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { damageEnemy } from '../rules/combat';
import { commandReachesHero } from '../rules/hero-moves';
import { currentLevel, type Command, type Enemy, type GameState, type Hero, type SimEvent } from '../rules/state';
import { closeInOn, hasTarget, type WeaponAttack } from '../rules/weapon-attacks';
import { meleeOf } from '../rules/weapons';
import { DASH_MOVE, dashReady } from './dash';
import { steeredWay, unrecalled } from './unrecalled-state';

/**
 * U-7's basic attack, in seconds, and tiles from U-7's edge to a machine's edge:
 *
 * - `swingSeconds`: one swing at most this often, whether attack is pressed again or held.
 * - `windUp`: from the start of a swing to its blow, which U-7 stands still for.
 * - `rooted`: how long U-7 stands still after the blow; it can walk again after, though not swing until `swingSeconds`.
 * - `reach` and `arc`: the blow hits every machine within `reach` in an arc `arc` degrees wide ahead of U-7.
 * - `aim`: each press of attack turns U-7 at once to the nearest machine in sight within `range` and a cone `cone`
 *   degrees wide ahead of it (the way the player steers, or else the way it faces), or with none there, the nearest
 *   within `range` any way round it, walking into `reach` of it first if it's further.
 * - `power`: times a roll of U-7's damage; `knockback`: tiles each machine hit is pushed back.
 * - `hitStop`: how long the whole game freezes as a blow lands.
 * - `charge`: what each machine hit earns for the EMP.
 * - `stepIn`: tiles U-7 steps forward into the blow over its wind-up, planting its weight.
 * - `recoil`: tiles U-7 is thrown back by a blow that lands, over the time it stands after it.
 */
export interface BasicAttackSettings {
  swingSeconds: number;
  windUp: number;
  rooted: number;
  reach: number;
  arc: number;
  aim: { cone: number; range: number };
  power: number;
  knockback: number;
  hitStop: number;
  charge: number;
  stepIn: number;
  recoil: number;
}

/** The basic attack's name, as the bare-handed attack in U-7's rules calls it. */
export const BASIC_ATTACK = 'basicAttack';

/**
 * The signals sent as U-7 starts a swing, as its blow lands on each machine it hits, and as a blow hits nothing, for
 * the look, the hit-stop and sound. A swing's signal carries U-7's id (`actorId`) and how long its wind-up lasts
 * (`seconds`), until the blow. A landed blow's signal is at the point it struck, on the machine's edge facing U-7, with
 * the way the blow went (`dirX`, `dirY`, a unit vector) and the machine's id.
 */
export const SWING_SIGNALS = { swung: 'swung', landed: 'swingLanded', missed: 'swingMissed' } as const;

/**
 * A swing under way: how long since the press, where it aims, whether its blow has struck, how long after the press it
 * did, and whether it landed.
 */
export interface Swing {
  seconds: number;
  aimX: number;
  aimY: number;
  struck: boolean;
  struckAt: number;
  landed: boolean;
}

/**
 * Where the basic attack is: the swing under way, the game time U-7 can next swing, whether a press came this step
 * before it could, which stands U-7 still waiting for it, and whether a press this step sent U-7 walking into reach of
 * a machine, which steering doesn't cancel that step.
 */
export interface BasicAttack {
  swing: Swing | null;
  readyAt: number;
  waiting: boolean;
  closingIn: boolean;
}

export const newBasicAttack = (): BasicAttack => ({ swing: null, readyAt: 0, waiting: false, closingIn: false });

/**
 * What U-7 does about walking this step, for its step: stand still for a swing or a press waiting for one, walk into
 * reach of a machine a press aimed at, or walk freely.
 */
export type SwingFooting = 'stand' | 'closeIn' | 'free';

const DEGREES = Math.PI / 180;

/** U-7's basic attack settings while it fights with its fists: when it has nothing in its hand whose attack takes over. */
export function basicAttackSettings(state: GameState): BasicAttackSettings | null {
  return (meleeOf(state).attack?.[BASIC_ATTACK] as BasicAttackSettings | undefined) ?? null;
}

const basicAttackOf = (state: GameState): BasicAttack => unrecalled(state).basicAttack;

/** Whether U-7 could swing its basic attack now: it fights with its fists, is free, and its last swing is over. */
export function swingReady(state: GameState): boolean {
  const { hero } = state;
  const attack = basicAttackOf(state);
  return basicAttackSettings(state) !== null && !hero.dead && hero.move === null && attack.swing === null && state.time >= attack.readyAt;
}

/** The swing U-7 is in the middle of, if any. */
export const swingUnderWay = (state: GameState): Swing | null => basicAttackOf(state).swing;

/**
 * The basic attack on a machine U-7 was sent to attack, such as by a click on it or a press of attack aimed at it: it
 * walks into reach, then swings at it once it can, and once only, so a single click is a single swing. Holding the
 * click, or attack, sends the attack again.
 */
export const BASIC: WeaponAttack<BasicAttackSettings> = {
  act(turn) {
    if (!hasTarget(turn)) return press(turn.state, null, turn.events);
    const { state, target, settings } = turn;
    const { hero } = state;
    if (edgeGap(hero, target) > settings.reach) return closeInOn(turn);
    hero.path = null;
    hero.moving = false;
    faceTowards(hero, target);
    if (state.time < basicAttackOf(state).readyAt) return;
    startSwing(state, settings, target, turn.events);
    hero.targetId = null;
  },
};

/**
 * Before a command reaches U-7: whether the basic attack deals with it instead. Attacking with nothing chosen swings
 * where U-7 stands; and a dash that's ready cancels a swing under way, then goes ahead.
 */
export function basicAttackCommand(state: GameState, command: Command, events: SimEvent[]): boolean {
  if (!basicAttackSettings(state)) return false;
  if (command.type === 'attackNearest') {
    if (commandReachesHero(state, command)) press(state, null, events);
    return true;
  }
  const attack = basicAttackOf(state);
  if (attack.swing && command.type === 'move' && command.name === DASH_MOVE && dashReady(state)) {
    attack.swing = null;
    attack.readyAt = state.time;
  }
  return false;
}

/**
 * A press of attack, once U-7 can swing: at `at` or else the nearest machine ahead, or any way round U-7, at once if it's in reach, or
 * walking into reach of it first; with none, at the air ahead. Until it can, U-7 stands still this step, waiting to
 * swing again.
 */
export function press(state: GameState, at: Enemy | null, events: SimEvent[]): void {
  const settings = basicAttackSettings(state);
  const { hero } = state;
  if (!settings || hero.dead || hero.move !== null) return;
  hero.interact = null;
  hero.targetId = null;
  hero.path = null;
  hero.moving = false;
  const attack = basicAttackOf(state);
  if (state.time < attack.readyAt) {
    attack.waiting = true;
    return;
  }
  const target = at ?? aimAt(state, settings);
  if (target && edgeGap(hero, target) > settings.reach) {
    faceTowards(hero, target);
    hero.targetId = target.id;
    attack.closingIn = true;
    return;
  }
  startSwing(state, settings, target, events);
}

/**
 * Each step, before U-7 walks: the swing under way, if any, its blow striking once its wind-up is over and the swing
 * ending `rooted` after. What U-7 does about walking this step.
 */
export function updateBasicAttack(state: GameState, dt: number, events: SimEvent[]): SwingFooting {
  const attack = basicAttackOf(state);
  const settings = basicAttackSettings(state);
  const { hero } = state;
  const free = settings !== null && !hero.dead && hero.move === null;
  const waiting = attack.waiting && free;
  const closingIn = attack.closingIn && free;
  attack.waiting = false;
  attack.closingIn = false;
  if (!free) attack.swing = null;
  const swing = attack.swing;
  if (swing && settings) {
    const before = swing.seconds;
    if (!swing.struck && swing.seconds >= settings.windUp) strike(state, settings, swing, events);
    swing.seconds += dt;
    plantWeight(state, settings, swing, before);
    if (swing.struck && swing.seconds >= settings.windUp + settings.rooted) attack.swing = null;
  }
  if (attack.swing !== null || waiting) return 'stand';
  return closingIn ? 'closeIn' : 'free';
}

/** Starts a swing at `target`, or the air ahead with none: its wind-up, then its blow. */
function startSwing(state: GameState, settings: BasicAttackSettings, target: Enemy | null, events: SimEvent[]): void {
  const { hero } = state;
  const ahead = aheadOf(state);
  if (target) faceTowards(hero, target);
  else {
    hero.facingX = ahead.x;
    hero.facingY = ahead.y;
  }
  hero.path = null;
  hero.moving = false;
  const attack = basicAttackOf(state);
  attack.swing = { seconds: 0, aimX: hero.facingX, aimY: hero.facingY, struck: false, struckAt: 0, landed: false };
  // Never again before this blow has struck, however short the time between swings is set.
  attack.readyAt = state.time + Math.max(settings.swingSeconds, settings.windUp + settings.rooted);
  events.push({
    type: 'Signal', name: SWING_SIGNALS.swung, x: hero.x, y: hero.y, actorId: hero.id, seconds: settings.windUp,
    ...(target ? { enemyId: target.id } : {}),
  });
}

/** The way a swing goes before it's aimed at a machine: the way the player steers, or else the way U-7 faces. */
function aheadOf(state: GameState): { x: number; y: number } {
  const { hero } = state;
  const way = steeredWay(state) ?? { x: hero.facingX, y: hero.facingY };
  const length = Math.hypot(way.x, way.y) || 1;
  return { x: way.x / length, y: way.y / length };
}

function faceTowards(hero: Hero, target: Enemy): void {
  const d = dist(hero.x, hero.y, target.x, target.y);
  if (d === 0) return;
  hero.facingX = (target.x - hero.x) / d;
  hero.facingY = (target.y - hero.y) / d;
}

/** The blow hits every machine in its arc. */
function strike(state: GameState, settings: BasicAttackSettings, swing: Swing, events: SimEvent[]): void {
  const { hero } = state;
  const melee = meleeOf(state);
  swing.struck = true;
  swing.struckAt = swing.seconds;
  let landed = false;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || !inArc(hero, swing.aimX, swing.aimY, e, settings.reach, settings.arc)) continue;
    landed = true;
    const crit = chance(state.rng, melee.critChance);
    const roll = range(state.rng, hero.damage[0], hero.damage[1]) + hero.bonusDamage;
    const amount = Math.max(1, Math.round(roll * settings.power * (crit ? melee.critMultiplier : 1)));
    const d = dist(hero.x, hero.y, e.x, e.y) || 1;
    hero.resource = Math.min(hero.maxResource, hero.resource + settings.charge);
    events.push(blowLanded(hero, swing, e));
    damageEnemy(state, e, amount, crit, (e.x - hero.x) / d, (e.y - hero.y) / d, settings.knockback, events);
  }
  swing.landed = landed;
  if (!landed) events.push({ type: 'Signal', name: SWING_SIGNALS.missed, x: hero.x, y: hero.y });
}

/**
 * U-7 putting its weight into a swing, this step, from `before` seconds into it to now: stepping forward along its aim
 * over the wind-up, then, after a blow that lands, thrown back from the blow to the swing's end. Walls stop it as any
 * move.
 */
function plantWeight(state: GameState, settings: BasicAttackSettings, swing: Swing, before: number): void {
  const { windUp, rooted } = settings;
  const forward = settings.stepIn * (shareBy(swing.seconds, 0, windUp) - shareBy(before, 0, windUp));
  const standing = windUp + rooted - swing.struckAt;
  const back = swing.landed
    ? settings.recoil * (shareBy(swing.seconds, swing.struckAt, standing) - shareBy(before, swing.struckAt, standing))
    : 0;
  const along = forward - back;
  if (along === 0) return;
  moveBody(currentLevel(state).level.map, state.hero, swing.aimX * along, swing.aimY * along);
}

/** How much of a stretch `length` seconds long from `start` is over at `t`, from 0 to 1; one of no length is over once passed. */
function shareBy(t: number, start: number, length: number): number {
  if (length <= 0) return t > start ? 1 : 0;
  return Math.min(1, Math.max(0, (t - start) / length));
}

/** A blow landing on `e`: where on its edge it struck and the way it went, from U-7 to it, or the swing's aim on top of it. */
function blowLanded(hero: Hero, swing: Swing, e: Enemy): SimEvent {
  const d = dist(hero.x, hero.y, e.x, e.y);
  const dirX = d > 0 ? (e.x - hero.x) / d : swing.aimX;
  const dirY = d > 0 ? (e.y - hero.y) / d : swing.aimY;
  return { type: 'Signal', name: SWING_SIGNALS.landed, x: e.x - dirX * e.r, y: e.y - dirY * e.r, enemyId: e.id, dirX, dirY };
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
/**
 * The machine a press of attack aims at: the nearest in the cone ahead, so steering chooses between machines, or else
 * the nearest any way round U-7, so it never punches the air with a machine beside or behind it.
 */
function aimAt(state: GameState, settings: BasicAttackSettings): Enemy | null {
  const ahead = aheadOf(state);
  return softLock(state, ahead, settings.aim.range, settings.aim.cone) ?? softLock(state, ahead, settings.aim.range, 360);
}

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
