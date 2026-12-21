import type { BladeHitLook, PlasmaBladeLook, SlamLook } from '../extensions/blade-effects';
import type { HitKind } from '../extensions/combo';
import type { HitClip } from '../extensions/hit-clips';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { PUNCH_CLIP_IMPACT, PUNCH_IMPACT } from './look';

/**
 * U-7's clip for each hit of its combo, and how far into it the blow lands, as a share of it. Each moment was measured
 * as the punch's was (`PUNCH_CLIP_IMPACT`): playing the clip from `hero.glb` headless, sampled 120 times along it, for
 * where `hand_r` (every hit but the punch is swung with the right) is furthest ahead of `spine_02` along the way the
 * model faces, or for the slams, where the hand comes down lowest at the end of its overhead swing.
 *
 * - `Melee_Hook`: the right hand furthest ahead 0.268 s into its 0.467 s.
 * - `Sword_Regular_A`: furthest ahead 0.238 s into its 0.433 s, as the diagonal slash comes down through the middle.
 * - `Sword_Regular_B`: furthest ahead 0.244 s into its 0.533 s, the middle of the low sweep.
 * - `Sword_Regular_C`: the overhead slam's downstroke, the hand dropping from 1.64 high at 0.60 s to 0.63 at 0.68 s,
 *   still 0.58 ahead, of its 2 s; an earlier swing at 0.2 s is the leap's lead-in.
 * - `Sword_Regular_Combo`: the hand comes furthest ahead four times, at 0.23, 0.70, 1.20 and 1.58 s (the last an
 *   overhead slam) of its 3 s; the flurry's blows (`hitTimes` in `content/hero.ts`) are timed to these at the pace its wind-up plays
 *   the clip.
 * - `Sword_Dash`: the lunge's thrust, furthest ahead 0.313 s into its 1.567 s, after the crouch.
 */
export const HIT_CLIPS: Record<HitKind, HitClip> = {
  punch: { clip: 'Punch', impact: PUNCH_CLIP_IMPACT },
  hook: { clip: 'Melee_Hook', impact: 0.268 / 0.467, recovery: 'Melee_Hook_Rec' },
  slashA: { clip: 'Sword_Regular_A', impact: 0.238 / 0.433, recovery: 'Sword_Regular_A_Rec' },
  sweepB: { clip: 'Sword_Regular_B', impact: 0.244 / 0.533, recovery: 'Sword_Regular_B_Rec' },
  slamC: { clip: 'Sword_Regular_C', impact: 0.68 / 2 },
  flurry: { clip: 'Sword_Regular_Combo', impact: 0.23 / 3, blows: [0.23 / 3, 0.7 / 3, 1.2 / 3, 1.58 / 3] },
  lunge: { clip: 'Sword_Dash', impact: 0.313 / 1.567 },
};

/** The hook lands like the punch, a little smaller, rocking the machine a little harder. */
export const HOOK_IMPACT: PunchImpactLook = {
  ...PUNCH_IMPACT, domeSize: 0.9, domeBrightness: 1.2, strikes: 2, sparks: 18, arcs: 3, dust: 0.7, jolt: 0.6,
};

/**
 * Each machine the slam lands on: the punch's bolts, sparks and arcs, thicker, and the machine rocked hard. Its dome,
 * dust and shake are one for the whole slam, where it lands (`SLAM`).
 */
export const SLAM_IMPACT: PunchImpactLook = {
  domeSize: 0, domeBrightness: 0, strikes: 5, sparks: 30, arcs: 8, dust: 0, screenKick: 0, screenShake: 0,
  jolt: 1.4, machineFlash: 4,
};

/**
 * The slam landing: the EMP's dome in U-7's core colour, as big as the slam's reach so it covers every machine it hits,
 * a wide ring of dust and a strong shake.
 */
export const SLAM: SlamLook = {
  domeBrightness: 1.5, seconds: 0.4, light: 1.7, dust: 4.2, dustThickness: 1.6, dustSeconds: 0.8,
  screenKick: 0.16, screenShake: 0.45, bolts: 6,
};

/**
 * U-7's plasma blade: out of the right forearm from `from` of the way from the elbow to the hand, along the forearm and
 * past the fist, `length` tiles; a bright core in U-7's core colour going white, with a soft glow round it in the
 * charge's blue-white, and its light on what's round it; snapping out over `snapOut` with a flash, folding in over
 * `foldIn`; and the thin trail it sweeps through the air as it swings, in U-7's core colour, bright at the tip and
 * see-through towards its inner edge, fading over `trail.seconds`.
 */
export const PLASMA_BLADE: PlasmaBladeLook = {
  from: 0.45, length: 0.9, core: 0.035, glow: 0.24, white: 0.6, brightness: 1.5,
  snapOut: 0.08, foldIn: 0.15, flash: { size: 0.9, brightness: 2.5, seconds: 0.12 },
  light: { reach: 1.1, intensity: 0.8 },
  trail: { seconds: 0.15, brightness: 0.85, from: 0.65, falloff: 2.5 },
};

/**
 * A blade landing: thin sparks flying off along the cut, short arcs crackling along it, a bright slash across the
 * machine and the machine flashing; the flurry's last blow lands with more of each.
 */
export const BLADE_HIT: BladeHitLook = {
  sparks: 14, spread: 0.3, arcs: 3, slash: { length: 0.9, seconds: 0.09, width: 1.5 }, machineFlash: 1.2, last: 2,
};
