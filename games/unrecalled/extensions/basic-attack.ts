import { wears } from './parts';
import { dist } from '../../../engine/core/math';
import { moveBody } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { commandReachesHero } from '../rules/hero-moves';
import { currentLevel, type Command, type Enemy, type GameState, type Hero, type SimEvent } from '../rules/state';
import { closeInOn, hasTarget, type WeaponAttack } from '../rules/weapon-attacks';
import {
  comboSwung, FIST_IN_PLACE, hitScale, hitSettings, isCut, nextHit, updateCombo, type ComboSettings, type HitKind, type HitSettings,
  type SwingSettings,
} from './combo';
import { angleOff, edgeGap, newSwing, spentMark, strikeDue, swingEnd, SWING_SIGNALS, type Swing } from './combo-blows';
import { DASH_MOVE, dashReady } from './dash';
import { canSwingBlade, energySettings, spendOnHit, spent } from './energy';
import { linking, linkWith, readyForLink } from './link';
import { steeredWay, unrecalled } from './unrecalled-state';

export { inArc, SWING_SIGNALS, type Swing } from './combo-blows';

/**
 * U-7's basic attack: its punch's swing (`SwingSettings` in `combo.ts`), how it aims, and the combo it opens, if any.
 *
 * - `aim`: each press of attack turns U-7 at once to the nearest machine in sight within `range` and a cone `cone`
 *   degrees wide ahead of it (the way the player steers, or else the way it faces), or with none there, the nearest
 *   within `range` any way round it, walking into the hit's `reach` of it first if it's further. A machine ready for
 *   Link within `range` is chosen first the same way, ahead of any other.
 * - `combo`: the hits each press plays the next of, starting with this punch (`combo.ts`); with none, every
 *   press punches.
 * - `buffer`: a press of attack up to this many seconds before U-7 can swing again is kept, and plays the moment it
 *   can, so a press made towards the end of a swing isn't lost; one earlier is dropped, and with none, every press
 *   before U-7 can swing is.
 */
export interface BasicAttackSettings extends SwingSettings {
  aim: { cone: number; range: number };
  combo?: ComboSettings;
  buffer?: number;
}

/** The basic attack's name, as the bare-handed attack in U-7's rules calls it. */
export const BASIC_ATTACK = 'basicAttack';

/**
 * Where the basic attack is: the swing under way, the game time U-7 can next swing, whether a press came this step
 * before it could, which stands U-7 still waiting for it, whether a press is kept for when it can (`buffered`), and
 * whether a press this step sent U-7 walking into reach of a machine, which steering doesn't cancel that step.
 */
export interface BasicAttack {
  swing: Swing | null;
  readyAt: number;
  waiting: boolean;
  buffered: boolean;
  closingIn: boolean;
}

export const newBasicAttack = (): BasicAttack => ({ swing: null, readyAt: 0, waiting: false, buffered: false, closingIn: false });

/**
 * What U-7 does about walking this step, for its step: stand still for a swing or a press waiting for one, walk into
 * reach of a machine a press aimed at, or walk freely.
 */
export type SwingFooting = 'stand' | 'closeIn' | 'free';

const DEGREES = Math.PI / 180;

/** U-7's basic attack settings, if its melee attacks that way. */
export function basicAttackSettings(state: GameState): BasicAttackSettings | null {
  return (state.rules.hero.melee.attack?.[BASIC_ATTACK] as BasicAttackSettings | undefined) ?? null;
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
 * The settings of the hit the next press plays: the punch, or the combo's next. Short of the blade's cost, a blade hit
 * is played as the fist hit in its place and the slam bare-handed, the combo going on; and spent, overheated or empty,
 * every press is the spent jab (`spentJab`).
 */
function nextHitSettings(state: GameState, settings: BasicAttackSettings): { kind: HitKind; hit: HitSettings } {
  if (spent(state)) return { kind: 'punch', hit: spentJab(state, settings) };
  const next = nextHit(state, settings.combo);
  const powered = canSwingBlade(state);
  const kind = isCut(next) && !powered ? FIST_IN_PLACE[next as keyof typeof FIST_IN_PLACE] : next;
  const hit = hitSettings(settings, settings.combo, kind);
  // Worn, the blade stays out for the slam and comes down with it; without it the slam is a punch.
  if (kind === 'slam' && wears(state, 'plasmaBlade') && powered) hit.blade = true;
  // The blade cuts harder than the fists.
  if (hit.blade && settings.combo) hit.power *= settings.combo.bladePower;
  return { kind, hit };
}

/**
 * The jab with no energy behind it: weaker by the energy's `spentPower` and slower by its `spentSlowdown`, costing
 * nothing and never moving the combo on.
 */
function spentJab(state: GameState, settings: BasicAttackSettings): HitSettings {
  const { spentPower, spentSlowdown } = energySettings(state)!;
  const jab = hitSettings(settings, settings.combo, 'punch');
  return {
    ...jab,
    swingSeconds: jab.swingSeconds * spentSlowdown,
    windUp: jab.windUp * spentSlowdown,
    rooted: jab.rooted * spentSlowdown,
    power: jab.power * spentPower,
    spent: true,
  };
}

/**
 * The basic attack on a machine U-7 was sent to attack, such as by a click on it or a press of attack aimed at it: it
 * walks into reach of the next hit, then swings at it once it can, and once only, so a single click is a single swing.
 * Holding the click, or attack, sends the attack again. A broken machine carrying a part is Linked with instead, as
 * soon as it's in Link's range.
 */
export const BASIC: WeaponAttack<BasicAttackSettings> = {
  act(turn) {
    if (!hasTarget(turn)) return press(turn.state, null, turn.events);
    const { state, target, settings } = turn;
    const { hero } = state;
    if (linkWith(state, target, turn.events)) return;
    if (edgeGap(hero, target) > nextHitSettings(state, settings).hit.reach) return closeInOn(turn);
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
 * where U-7 stands; and a dash that's ready cancels a swing under way, then goes ahead, the combo keeping its place.
 */
export function basicAttackCommand(state: GameState, command: Command, events: SimEvent[]): boolean {
  if (!basicAttackSettings(state)) return false;
  const attack = basicAttackOf(state);
  // Anything else U-7 is told to do, such as walking or attacking a machine clicked, drops a press kept for later.
  if (command.type !== 'attackNearest') {
    attack.buffered = false;
    if (attack.swing && command.type === 'move' && command.name === DASH_MOVE && dashReady(state)) {
      attack.swing = null;
      attack.readyAt = state.time;
    }
    return false;
  }
  if (commandReachesHero(state, command)) press(state, null, events);
  return true;
}

/**
 * A press of attack, once U-7 can swing: at `at` or else the machine `aimAt` chooses, at once if it's within the next
 * hit's reach, or walking into reach of it first; a broken machine carrying a part in Link's range is Linked with
 * instead, the combo keeping its place. With no machine, it swings at the air ahead. Until it can, U-7 stands still
 * this step, waiting to swing again, and a press within the settings' `buffer` of when it can is kept for then.
 */
export function press(state: GameState, at: Enemy | null, events: SimEvent[]): void {
  const settings = basicAttackSettings(state);
  const { hero } = state;
  if (!settings || hero.dead || hero.move !== null) return;
  hero.opening = null;
  hero.targetId = null;
  hero.path = null;
  hero.moving = false;
  const attack = basicAttackOf(state);
  if (state.time < attack.readyAt) {
    attack.waiting = true;
    if (attack.readyAt - state.time <= (settings.buffer ?? 0)) attack.buffered = true;
    return;
  }
  attack.buffered = false;
  const target = at ?? aimAt(state, settings);
  if (target && linkWith(state, target, events)) return;
  if (target && edgeGap(hero, target) > nextHitSettings(state, settings).hit.reach) {
    faceTowards(hero, target);
    hero.targetId = target.id;
    attack.closingIn = true;
    return;
  }
  startSwing(state, settings, target, events);
}

/**
 * Each step, before U-7 walks: a press kept for when U-7 can swing again, played as soon as it can, or dropped when
 * the player `walking` it (steering, or holding the ground) walks it away between swings, before it can swing and
 * with no press this step;
 * the swing under way, if any, its blow striking as its wind-up ends and the swing ending `rooted` after it; and the
 * combo kept going while U-7 attacks, Link included. What U-7 does about walking this step.
 */
export function updateBasicAttack(state: GameState, dt: number, events: SimEvent[], walking = false): SwingFooting {
  const attack = basicAttackOf(state);
  const settings = basicAttackSettings(state);
  const { hero } = state;
  // Only while U-7 is free to walk and can't swing yet, so steering that aims a press the moment it plays keeps it.
  if (walking && attack.swing === null && !attack.waiting && state.time < attack.readyAt) attack.buffered = false;
  pressKept(state, events);
  const free = settings !== null && !hero.dead && hero.move === null;
  const waiting = attack.waiting && free;
  const closingIn = attack.closingIn && free;
  attack.waiting = false;
  attack.closingIn = false;
  if (!free) attack.swing = null;
  const swing = attack.swing;
  if (swing) {
    const before = swing.seconds;
    strikeDue(state, swing, events);
    swing.seconds += dt;
    plantWeight(state, swing, before);
    if (swing.struck && swing.seconds >= swingEnd(swing.hit)) attack.swing = null;
  }
  const attacking = attack.swing !== null || waiting || closingIn || (free && hero.targetId !== null) || linking(state);
  updateCombo(state, settings?.combo, attack.swing !== null, attacking, events);
  if (attack.swing !== null || waiting) return 'stand';
  return closingIn ? 'closeIn' : 'free';
}

/**
 * A press kept from before U-7 could swing, played the moment it can; dropped once U-7 isn't free to swing, such as
 * when it dies, Links or dashes.
 */
function pressKept(state: GameState, events: SimEvent[]): void {
  const attack = basicAttackOf(state);
  if (!attack.buffered) return;
  const { hero } = state;
  if (basicAttackSettings(state) === null || hero.dead || hero.move !== null) attack.buffered = false;
  else if (state.time >= attack.readyAt) press(state, null, events);
}

/** Starts a swing of the next hit at `target`, or the air ahead with none: its wind-up, then its blow. */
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
  const { kind, hit } = nextHitSettings(state, settings);
  if (!hit.spent) spendOnHit(state, kind, hit.blade === true, events);
  const attack = basicAttackOf(state);
  attack.swing = newSwing(kind, hit, hero.facingX, hero.facingY, hitScale(settings.combo, kind));
  // Never again before this swing's blow has struck, however short the time between swings is set.
  const nextSwing = Math.max(hit.swingSeconds, swingEnd(hit));
  attack.readyAt = state.time + nextSwing;
  comboSwung(state, settings.combo, hit, events);
  events.push({
    type: 'Signal', name: SWING_SIGNALS.swung, x: hero.x, y: hero.y, actorId: hero.id, seconds: hit.windUp,
    rest: nextSwing - hit.windUp, kind, ...(hit.blade ? { blade: true } : {}), ...spentMark(hit),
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

/**
 * U-7 putting its weight into a swing, this step, from `before` seconds into it to now: stepping forward along its aim
 * over the wind-up, then, after a blow that lands, thrown back from the blow to the swing's end. Walls stop it as any
 * move.
 */
function plantWeight(state: GameState, swing: Swing, before: number): void {
  const { windUp, stepIn, recoil } = swing.hit;
  const forward = stepIn * (shareBy(swing.seconds, 0, windUp) - shareBy(before, 0, windUp));
  const standing = swingEnd(swing.hit) - swing.struckAt;
  const back = swing.landed
    ? recoil * (shareBy(swing.seconds, swing.struckAt, standing) - shareBy(before, swing.struckAt, standing))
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

/**
 * The machine a press of attack aims at: a machine ready for Link first, so the press always finishes it; then the
 * nearest in the cone ahead, so steering chooses between machines, or else the nearest any way round U-7, so it never
 * punches the air with a machine beside or behind it.
 */
function aimAt(state: GameState, settings: BasicAttackSettings): Enemy | null {
  const ahead = aheadOf(state);
  const { cone, range } = settings.aim;
  const ready = (e: Enemy) => readyForLink(state, e);
  return softLock(state, ahead, range, cone, ready) ?? softLock(state, ahead, range, 360, ready)
    ?? softLock(state, ahead, range, cone) ?? softLock(state, ahead, range, 360);
}

/**
 * The nearest living machine in sight within `range` of U-7's edge and a cone `degrees` wide along `ahead`, of those
 * `only` allows.
 */
export function softLock(
  state: GameState,
  ahead: { x: number; y: number },
  range: number,
  degrees: number,
  only: (e: Enemy) => boolean = () => true,
): Enemy | null {
  const { hero } = state;
  const { map } = currentLevel(state).level;
  let best: Enemy | null = null;
  let bestGap = Infinity;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || !only(e)) continue;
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
