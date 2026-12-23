import type { GameState } from '../rules/state';
import { unrecalled } from './unrecalled-state';

/**
 * The combo's hits, played one per press: the charged left punch, a right hook, then, its finisher, a leaping
 * bare-handed overhead slam.
 */
export const COMBO_HITS = ['punch', 'hook', 'slam'] as const;

export type HitKind = (typeof COMBO_HITS)[number];

/**
 * One swing's numbers, in seconds, and tiles from U-7's edge to a machine's edge:
 *
 * - `swingSeconds`: one swing at most this often, whether attack is pressed again or held.
 * - `windUp`: from the start of a swing to its blow, which U-7 stands still for.
 * - `rooted`: how long U-7 stands still after its blow; it can walk again after, though not swing until
 *   `swingSeconds`.
 * - `reach` and `arc`: the blow hits every machine within `reach` in an arc `arc` degrees wide ahead of U-7; a press
 *   walks U-7 into `reach` of the machine it aims at first.
 * - `power`: times a roll of U-7's damage; `knockback`: tiles each machine hit is pushed back.
 * - `stepIn`: tiles U-7 steps forward into the blow over its wind-up, planting its weight.
 * - `recoil`: tiles U-7 is thrown back by a blow that lands, over the time it stands after it.
 */
export interface SwingSettings {
  swingSeconds: number;
  windUp: number;
  rooted: number;
  reach: number;
  arc: number;
  power: number;
  knockback: number;
  stepIn: number;
  recoil: number;
}

/**
 * A hit of the combo: a swing, and what makes it more than one blow in an arc.
 *
 * - `radius`: the blow comes down at a point `reach` ahead of U-7's edge and hits every machine whose middle is within
 *   `radius` tiles of it, any way round, behind U-7 too when it reaches that far.
 */
export interface HitSettings extends SwingSettings {
  radius?: number;
}

/**
 * The combo on the one attack button (`COMBO_HITS`), each press the next hit of it, its punch the basic attack's own
 * settings and every other hit's in `hits`. With no attack for `resetAfter` seconds after a swing ends, the combo
 * starts again from its first hit; it does so too once its finisher is over. For tuning: every hit's times are
 * `timeScale` times their own (higher is slower), and the finisher deals `finisherPower` times its damage.
 */
export interface ComboSettings {
  resetAfter: number;
  timeScale: number;
  finisherPower: number;
  hits: Record<Exclude<HitKind, 'punch'>, HitSettings>;
}

/** Where the combo is: the step of it the next press plays, and the game time U-7 last attacked. */
export interface Combo {
  step: number;
  attackedAt: number;
}

export const newCombo = (): Combo => ({ step: 0, attackedAt: 0 });

/**
 * The signal sent as the slam comes down, at the point it lands with the way it went (`dirX`, `dirY`) and the
 * finisher's power (`scale`), whether or not it hits a machine.
 */
export const COMBO_SIGNALS = { slammed: 'slammed' } as const;

const comboOf = (state: GameState): Combo => unrecalled(state).combo;

/** The hit the next press plays: with no combo, always the punch; the first once the combo is used up. */
export function nextHit(state: GameState, settings: ComboSettings | undefined): HitKind {
  if (!settings) return 'punch';
  const combo = comboOf(state);
  return COMBO_HITS[usedUp(combo) ? 0 : combo.step]!;
}

/** Whether the combo has played all its hits, so it starts again from its first. */
const usedUp = (combo: Combo): boolean => combo.step >= COMBO_HITS.length;

/**
 * A hit's settings for its next swing: the punch's own (`punch`) or the combo's, its times by the combo's time scale,
 * and the finisher's power by its finisher power. A fresh copy each swing, so
 * tuning a setting takes effect from the next one.
 */
export function hitSettings(punch: SwingSettings, settings: ComboSettings | undefined, kind: HitKind): HitSettings {
  const own: HitSettings = kind === 'punch' || !settings ? punch : settings.hits[kind];
  if (!settings) return { ...own };
  const { timeScale } = settings;
  return {
    ...own,
    swingSeconds: own.swingSeconds * timeScale,
    windUp: own.windUp * timeScale,
    rooted: own.rooted * timeScale,
    power: own.power * hitScale(settings, kind),
  };
}

/** How much harder a hit lands than its own settings say, and how much bigger it looks: the finisher by its power. */
export function hitScale(settings: ComboSettings | undefined, kind: HitKind): number {
  return settings && kind === COMBO_HITS[COMBO_HITS.length - 1] ? settings.finisherPower : 1;
}

/** As a swing starts: the combo starts again if it's used up. */
export function comboSwung(state: GameState): void {
  const combo = comboOf(state);
  if (usedUp(combo)) combo.step = 0;
  combo.attackedAt = state.time;
}

/** As a hit's blow comes: the next press plays the combo's next hit. */
export function comboStruck(state: GameState): void {
  comboOf(state).step += 1;
}

/**
 * Each step: with no combo, its place is lost. Otherwise the combo starts again once its finisher's swing is over
 * (while U-7 is `swinging`, it isn't), even with attack held, and `resetAfter` seconds after U-7 last attacked; while
 * it's `attacking` (swinging, or going at a machine to), the combo keeps going.
 */
export function updateCombo(state: GameState, settings: ComboSettings | undefined, swinging: boolean, attacking: boolean): void {
  const combo = comboOf(state);
  if (!settings) {
    combo.step = 0;
    return;
  }
  if (!swinging && usedUp(combo)) combo.step = 0;
  if (attacking) combo.attackedAt = state.time;
  else if (state.time - combo.attackedAt >= settings.resetAfter) combo.step = 0;
}
