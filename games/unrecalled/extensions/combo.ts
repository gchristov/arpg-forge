import type { GameState, SimEvent } from '../rules/state';
import { wears } from './parts';
import { unrecalled } from './unrecalled-state';

/**
 * The combo's hits, played one per press: the charged left punch, a right hook, then, while U-7 wears the plasma blade
 * (`parts.ts`), the blade's diagonal slash and low sweep, and, its finisher, a leaping overhead slam: a power punch
 * bare-handed, or brought down with the blade while it's worn.
 */
export const COMBO_HITS = ['punch', 'hook', 'slashA', 'sweepB', 'slam'] as const;

export type HitKind = (typeof COMBO_HITS)[number];

/** The hits swung with the plasma blade, which land as a cut; the rest are the fists'. */
export const BLADE_HITS = ['slashA', 'sweepB'] as const satisfies readonly HitKind[];

export type FistHit = Exclude<HitKind, (typeof BLADE_HITS)[number]>;

/**
 * The fist hit played in a blade hit's place while U-7 can't swing its blade, short of energy or overheated: the jab for
 * the slash and the hook for the sweep, so the combo keeps going, jab, hook, jab, hook, slam.
 */
export const FIST_IN_PLACE: Record<(typeof BLADE_HITS)[number], FistHit> = { slashA: 'punch', sweepB: 'hook' };

/** The combo without the blade: its fists' hits alone. */
export const FIST_HITS = COMBO_HITS.filter((kind): kind is FistHit => !isCut(kind));

/** Whether a hit of this kind, as a swing's signal names it, lands as a cut of the blade. */
export function isCut(kind: string | undefined): boolean {
  return (BLADE_HITS as readonly string[]).includes(kind ?? '');
}

/** Whether a swing's signal is of a blow of the blade: a blade hit, or the slam brought down with the blade (`blade`). */
export const landsAsCut = (signal: { kind?: string; blade?: boolean }): boolean => signal.blade === true || isCut(signal.kind);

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
 * - `blade`: swung with the plasma blade, which snaps out for it if it isn't out already.
 * - `radius`: the blow comes down at a point `reach` ahead of U-7's edge and hits every machine whose middle is within
 *   `radius` tiles of it, any way round, behind U-7 too when it reaches that far.
 * - `spent`: the spent jab, swung while U-7 is overheated (`energy.ts`), which doesn't move the combo on.
 */
export interface HitSettings extends SwingSettings {
  blade?: boolean;
  radius?: number;
  spent?: boolean;
}

/**
 * The combo on the one attack button (`COMBO_HITS`), each press the next hit of it, its punch the basic attack's own
 * settings and every other hit's in `hits`. With no attack for `resetAfter` seconds after a swing ends, the combo
 * starts again from its first hit and the blade folds away; it does so too once its finisher is over. For tuning:
 * every hit's times are `timeScale` times their own (higher is slower), blade hits reach `bladeReach` times as far and
 * deal `bladePower` times their damage, the slam with the blade worn among them, and the finisher deals
 * `finisherPower` times its damage.
 */
export interface ComboSettings {
  resetAfter: number;
  timeScale: number;
  bladeReach: number;
  bladePower: number;
  finisherPower: number;
  hits: Record<Exclude<HitKind, 'punch'>, HitSettings>;
}

/** Where the combo is: the step of it the next press plays, the game time U-7 last attacked, and whether the blade is out. */
export interface Combo {
  step: number;
  attackedAt: number;
  bladeOut: boolean;
}

export const newCombo = (): Combo => ({ step: 0, attackedAt: 0, bladeOut: false });

/**
 * The signals sent as the blade snaps out and folds away, at U-7 with its id (`actorId`), and as the slam comes down,
 * at the point it lands with the way it went (`dirX`, `dirY`) and the finisher's power (`scale`), whether or not it
 * hits a machine.
 */
export const COMBO_SIGNALS = { bladeOut: 'bladeOut', bladeIn: 'bladeIn', slammed: 'slammed' } as const;

const comboOf = (state: GameState): Combo => unrecalled(state).combo;

/** Whether the plasma blade is out. */
export const bladeOut = (state: GameState): boolean => comboOf(state).bladeOut;

/** The hits of the combo U-7 plays now: every one while it wears the plasma blade, its fists' alone without. */
export const comboHits = (state: GameState): readonly HitKind[] => (wears(state, 'plasmaBlade') ? COMBO_HITS : FIST_HITS);

/** The hit the next press plays: with no combo, always the punch; the first once the combo is used up. */
export function nextHit(state: GameState, settings: ComboSettings | undefined): HitKind {
  if (!settings) return 'punch';
  const hits = comboHits(state);
  const { step } = comboOf(state);
  return hits[step >= hits.length ? 0 : step]!;
}

/** Whether the combo has played all its hits, so it starts again from its first. */
const usedUp = (state: GameState): boolean => comboOf(state).step >= comboHits(state).length;

/**
 * A hit's settings for its next swing: the punch's own (`punch`) or the combo's, its times by the combo's time scale, a
 * blade hit's reach by its blade reach, and the finisher's power by its finisher power. A fresh copy each swing, so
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
    reach: own.blade ? own.reach * settings.bladeReach : own.reach,
    power: own.power * hitScale(settings, kind),
  };
}

/** How much harder a hit lands than its own settings say, and how much bigger it looks: the finisher by its power. */
export function hitScale(settings: ComboSettings | undefined, kind: HitKind): number {
  return settings && kind === COMBO_HITS[COMBO_HITS.length - 1] ? settings.finisherPower : 1;
}

/**
 * As a swing starts: the combo starts again if it's used up; the blade comes out for a blade hit, if it isn't out
 * already, over its wind-up, whose length the signal carries (`seconds`) so the look has it fully out by the blow, with
 * the blade's reach (`scale`) so the look keeps its length until it's folded away; and it folds away for a hit of the
 * fists. While the blade is worn the slam is swung with it (`blade`), so it stays out for the slam.
 */
export function comboSwung(state: GameState, settings: ComboSettings | undefined, hit: HitSettings, events: SimEvent[]): void {
  const combo = comboOf(state);
  if (usedUp(state)) startAgain(state, events);
  combo.attackedAt = state.time;
  if (!hit.blade) {
    foldBlade(state, events);
    return;
  }
  if (combo.bladeOut) return;
  combo.bladeOut = true;
  const { hero } = state;
  events.push({
    type: 'Signal', name: COMBO_SIGNALS.bladeOut, x: hero.x, y: hero.y, actorId: hero.id, seconds: hit.windUp,
    scale: settings?.bladeReach ?? 1,
  });
}

/** As a hit's blow comes: the next press plays the combo's next hit. A spent jab's blow doesn't call this. */
export function comboStruck(state: GameState): void {
  comboOf(state).step += 1;
}

/**
 * Each step: with no combo, its place is lost and the blade folds away, as it does once U-7 no longer wears it.
 * Otherwise the combo starts again, folding the blade away, once its finisher's swing is over (while U-7 is
 * `swinging`, it isn't), even with attack held, and `resetAfter` seconds after U-7 last attacked; while it's
 * `attacking` (swinging, or going at a machine to), the combo keeps going.
 */
export function updateCombo(
  state: GameState, settings: ComboSettings | undefined, swinging: boolean, attacking: boolean, events: SimEvent[],
): void {
  const combo = comboOf(state);
  if (!wears(state, 'plasmaBlade')) foldBlade(state, events);
  if (!settings) {
    startAgain(state, events);
    return;
  }
  if (!swinging && usedUp(state)) startAgain(state, events);
  if (attacking) combo.attackedAt = state.time;
  else if (state.time - combo.attackedAt >= settings.resetAfter) startAgain(state, events);
}

/** The combo started again from its first hit, with the blade folded away. */
function startAgain(state: GameState, events: SimEvent[]): void {
  comboOf(state).step = 0;
  foldBlade(state, events);
}

/** The blade folds away, if it's out. */
function foldBlade(state: GameState, events: SimEvent[]): void {
  const combo = comboOf(state);
  if (!combo.bladeOut) return;
  combo.bladeOut = false;
  const { hero } = state;
  events.push({ type: 'Signal', name: COMBO_SIGNALS.bladeIn, x: hero.x, y: hero.y, actorId: hero.id });
}
