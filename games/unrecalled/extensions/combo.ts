import type { GameState, SimEvent } from '../rules/state';
import { unrecalled } from './unrecalled-state';

/** The hits a chain is made of: the charged left punch, a right hook, and the plasma blade's swings and finishers. */
export type HitKind = 'punch' | 'hook' | 'slashA' | 'sweepB' | 'slamC' | 'flurry' | 'lunge';

/** The chains to compare by feel, each a run of hits played one per press, the last its finisher. */
export const CHAINS = {
  full: ['punch', 'hook', 'slashA', 'sweepB', 'slamC'],
  short: ['punch', 'slashA', 'slamC'],
  quick: ['punch', 'slamC'],
  flurry: ['punch', 'hook', 'flurry'],
  lunge: ['punch', 'hook', 'lunge'],
} as const satisfies Record<string, readonly HitKind[]>;

export type ChainName = keyof typeof CHAINS;

/** The blade's hits that land as a cut, for the look and sound; the slam lands as a slam. */
const CUTS: ReadonlySet<string | undefined> = new Set<HitKind>(['slashA', 'sweepB', 'flurry', 'lunge']);

/** Whether a hit of this kind, as a swing's signal names it, lands as a cut of the blade. */
export const isCut = (kind: string | undefined): boolean => CUTS.has(kind);

/**
 * One swing's numbers, in seconds, and tiles from U-7's edge to a machine's edge:
 *
 * - `swingSeconds`: one swing at most this often, whether attack is pressed again or held.
 * - `windUp`: from the start of a swing to its blow, which U-7 stands still for.
 * - `rooted`: how long U-7 stands still after its last blow; it can walk again after, though not swing until
 *   `swingSeconds`.
 * - `reach` and `arc`: the blow hits every machine within `reach` in an arc `arc` degrees wide ahead of U-7; a press
 *   walks U-7 into `reach` of the machine it aims at first.
 * - `power`: times a roll of U-7's damage; `knockback`: tiles each machine hit is pushed back.
 * - `charge`: what each machine hit earns for the EMP.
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
  charge: number;
  stepIn: number;
  recoil: number;
}

/**
 * A hit of a chain: a swing, and what makes it more than one blow in an arc.
 *
 * - `blade`: swung with the plasma blade, which snaps out for it if it isn't out already.
 * - `radius`: the blow comes down at a point `reach` ahead of U-7's edge and hits every machine whose middle is within
 *   `radius` tiles of it, any way round, behind U-7 too when it reaches that far.
 * - `hitTimes`: more blows after the first, each this many seconds after the wind-up, each hitting the arc again.
 * - `lunge`: from the end of the wind-up U-7 lunges `distance` tiles along its aim at `speed` tiles a second, through
 *   machines but stopped by walls, cutting each machine whose edge it passes within `cutWithin` of its own, once, and
 *   ending just past any machine it would end inside.
 */
export interface HitSettings extends SwingSettings {
  blade?: boolean;
  radius?: number;
  hitTimes?: number[];
  lunge?: { distance: number; speed: number; cutWithin: number };
}

/**
 * The combo on the one attack button: the chain played (`chain`), each press the next hit of it, its punch the basic
 * attack's own settings and every other hit's in `hits`. With no attack for `resetAfter` seconds after a swing ends, the
 * chain starts again from its first hit and the blade folds away; it does so too once its finisher is over. For tuning:
 * every hit's times are `tempo` times their own, blade hits reach `bladeReach` times as far, and the finisher deals
 * `finisherPower` times its damage.
 */
export interface ComboSettings {
  chain: ChainName;
  resetAfter: number;
  tempo: number;
  bladeReach: number;
  finisherPower: number;
  hits: Record<Exclude<HitKind, 'punch'>, HitSettings>;
}

/**
 * Where the combo is: the chain it's on, the step of it the next press plays, the game time U-7 last attacked, and
 * whether the blade is out.
 */
export interface Combo {
  chain: ChainName;
  step: number;
  attackedAt: number;
  bladeOut: boolean;
}

export const newCombo = (): Combo => ({ chain: 'full', step: 0, attackedAt: 0, bladeOut: false });

/**
 * The signals sent as the blade snaps out and folds away, at U-7 with its id (`actorId`), and as `slamC` comes down,
 * at the point it lands with the way it went (`dirX`, `dirY`), whether or not it hits a machine.
 */
export const COMBO_SIGNALS = { bladeOut: 'bladeOut', bladeIn: 'bladeIn', slammed: 'slammed' } as const;

const comboOf = (state: GameState): Combo => unrecalled(state).combo;

/** The hits of the chain `settings` plays. */
export const chainOf = (settings: ComboSettings): readonly HitKind[] => CHAINS[settings.chain];

/** Whether the plasma blade is out. */
export const bladeOut = (state: GameState): boolean => comboOf(state).bladeOut;

/**
 * The hit the next press plays: with no combo, always the punch; the chain's first once it's used up, or when the
 * chain chosen isn't the one it was on.
 */
export function nextHit(state: GameState, settings: ComboSettings | undefined): HitKind {
  if (!settings) return 'punch';
  const combo = comboOf(state);
  return chainOf(settings)[startsAgain(combo, settings) ? 0 : combo.step]!;
}

/** Whether the combo starts again from its first hit: its chain is used up, or another chain is chosen. */
const startsAgain = (combo: Combo, settings: ComboSettings): boolean =>
  combo.chain !== settings.chain || combo.step >= chainOf(settings).length;

/**
 * A hit's settings for its next swing: the punch's own (`punch`) or the combo's, its times by the combo's tempo, a
 * blade hit's reach by its blade reach, and the finisher's power by its finisher power. A fresh copy each swing, so
 * tuning a setting takes effect from the next one.
 */
export function hitSettings(punch: SwingSettings, settings: ComboSettings | undefined, kind: HitKind): HitSettings {
  const own: HitSettings = kind === 'punch' || !settings ? punch : settings.hits[kind];
  if (!settings) return { ...own };
  const { tempo } = settings;
  const finisher = isFinisher(settings, kind);
  return {
    ...own,
    swingSeconds: own.swingSeconds * tempo,
    windUp: own.windUp * tempo,
    rooted: own.rooted * tempo,
    ...(own.hitTimes ? { hitTimes: own.hitTimes.map((t) => t * tempo) } : {}),
    reach: own.blade ? own.reach * settings.bladeReach : own.reach,
    power: finisher ? own.power * settings.finisherPower : own.power,
  };
}

/** Whether `kind` is the chain's finisher, its last hit, after which the chain starts again. */
export function isFinisher(settings: ComboSettings, kind: HitKind): boolean {
  const chain = chainOf(settings);
  return chain.length > 1 && chain[chain.length - 1] === kind;
}

/**
 * As a swing starts: the chain starts again if it's used up or another is chosen, folding the blade away; and the
 * blade comes out for a blade hit, if it isn't out already, over its wind-up, whose length the signal carries
 * (`seconds`) so the look has it fully out by the blow.
 */
export function comboSwung(state: GameState, settings: ComboSettings | undefined, hit: HitSettings, events: SimEvent[]): void {
  const combo = comboOf(state);
  if (settings && startsAgain(combo, settings)) startAgain(state, settings, events);
  combo.attackedAt = state.time;
  if (hit.blade && !combo.bladeOut) {
    combo.bladeOut = true;
    const { hero } = state;
    events.push({ type: 'Signal', name: COMBO_SIGNALS.bladeOut, x: hero.x, y: hero.y, actorId: hero.id, seconds: hit.windUp });
  }
}

/** As a hit's first blow comes: the next press plays the chain's next hit. */
export function comboStruck(state: GameState): void {
  comboOf(state).step += 1;
}

/**
 * Each step: with no combo (U-7 isn't fighting with its fists), its place is lost and the blade folds away. Otherwise
 * the chain starts again, folding the blade away, when another chain is chosen, once its finisher's swing is over
 * (while U-7 is `swinging`, it isn't), even with attack held, and `resetAfter` seconds after U-7 last attacked; while
 * it's `attacking` (swinging, or going at a machine to), the chain keeps going.
 */
export function updateCombo(
  state: GameState, settings: ComboSettings | undefined, swinging: boolean, attacking: boolean, events: SimEvent[],
): void {
  const combo = comboOf(state);
  if (!settings) {
    startAgain(state, undefined, events);
    return;
  }
  if (combo.chain !== settings.chain || (!swinging && startsAgain(combo, settings))) startAgain(state, settings, events);
  if (attacking) combo.attackedAt = state.time;
  else if (state.time - combo.attackedAt >= settings.resetAfter) startAgain(state, settings, events);
}

/** The chain started again from its first hit, on the chain `settings` chooses, with the blade folded away. */
function startAgain(state: GameState, settings: ComboSettings | undefined, events: SimEvent[]): void {
  const combo = comboOf(state);
  if (settings) combo.chain = settings.chain;
  combo.step = 0;
  if (!combo.bladeOut) return;
  combo.bladeOut = false;
  const { hero } = state;
  events.push({ type: 'Signal', name: COMBO_SIGNALS.bladeIn, x: hero.x, y: hero.y, actorId: hero.id });
}
