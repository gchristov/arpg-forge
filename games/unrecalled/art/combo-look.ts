import type { BladeHitLook, PlasmaBladeLook } from '../extensions/blade-effects';
import type { HitKind } from '../extensions/combo';
import type { HitClip } from '../extensions/hit-clips';
import type { HitLooks } from '../extensions/hit-looks';
import type { SlamLook } from '../extensions/slam-effects';
import { PUNCH_CLIP_IMPACT } from './look';

/**
 * U-7's clip for each hit of its combo, and how far into it the blow lands, as a share of it. Each moment was measured
 * as the punch's was (`PUNCH_CLIP_IMPACT`): playing the clip from `hero.glb` headless, sampled 120 times along it, for
 * where `hand_r` (every hit but the punch is swung with the right) is furthest ahead of `spine_02` along the way the
 * model faces, or for the slam, where the hand comes down lowest at the end of its overhead swing.
 *
 * - `Melee_Hook`: the right hand furthest ahead 0.268 s into its 0.467 s.
 * - `Sword_Regular_A`: furthest ahead 0.238 s into its 0.433 s, as the diagonal slash comes down through the middle.
 * - `Sword_Regular_B`: furthest ahead 0.244 s into its 0.533 s, the middle of the low sweep.
 * - `Sword_Regular_C`, swung bare-handed: the overhead slam's downstroke, the hand dropping from 1.64 high at 0.60 s to 0.63 at 0.68 s,
 *   still 0.58 ahead, of its 2 s; an earlier swing at 0.2 s is the leap's lead-in.
 */
export const HIT_CLIPS: Record<HitKind, HitClip> = {
  punch: { clip: 'Punch', impact: PUNCH_CLIP_IMPACT },
  hook: { clip: 'Melee_Hook', impact: 0.268 / 0.467, recovery: 'Melee_Hook_Rec' },
  slashA: { clip: 'Sword_Regular_A', impact: 0.238 / 0.433, recovery: 'Sword_Regular_A_Rec' },
  sweepB: { clip: 'Sword_Regular_B', impact: 0.244 / 0.533, recovery: 'Sword_Regular_B_Rec' },
  slam: { clip: 'Sword_Regular_C', impact: 0.68 / 2 },
};

/**
 * How each hit of the combo looks, building hit by hit, each a multiple of the base look of a blow (`PUNCH_IMPACT`,
 * `PUNCH_CHARGE`), which is the jab's:
 *
 * - the jab: quick and light, a small dome, the fist charging in the core's blue, and the machine flinching;
 * - the hook: a bigger, brighter dome, more kick and shake, the fist charging bigger and brighter, and the machine
 *   twisted away from the side the hook swept in from;
 * - the slam: its dome over all it hits, the most shake, the fist white-hot, and each machine staggering back.
 */
export const HIT_LOOKS: HitLooks = {
  punch: {
    domeSize: 1, domeBrightness: 1, kick: 1, shake: 1, sparks: 1, arcs: 1, flash: 1,
    chargeGlow: 1, chargeBrightness: 1, whiteness: 0.3,
    reaction: 'flinch', reactionStrength: 1, reactionSeconds: 0.1,
  },
  hook: {
    domeSize: 1.45, domeBrightness: 1.15, kick: 1.5, shake: 1.8, sparks: 1.4, arcs: 1.25, flash: 1.15,
    chargeGlow: 1.25, chargeBrightness: 1.3, whiteness: 0.65,
    reaction: 'turn', reactionStrength: 1.6, reactionSeconds: 0.28,
  },
  slam: {
    domeSize: 1, domeBrightness: 1.2, kick: 3, shake: 5, sparks: 1.6, arcs: 2, flash: 1.35,
    chargeGlow: 1.6, chargeBrightness: 1.7, whiteness: 1,
    reaction: 'stagger', reactionStrength: 3.2, reactionSeconds: 0.32,
  },
};

/**
 * The slam landing, past what its hit look gives it: a dome of energy in U-7's core colour, as big as the slam's reach
 * so it covers every machine it hits, a wide ring of dust, the floor cracked under it, and the view pushed in for an
 * instant.
 */
export const SLAM: SlamLook = {
  seconds: 0.4, light: 1.7, dust: 4.2, dustThickness: 1.6, dustSeconds: 0.8, bolts: 6,
  cracks: 0.75, crackSeconds: 3, pushIn: 0.06, pushInSeconds: 0.15,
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
  snapOut: 0.22, foldIn: 0.15, flash: { size: 0.9, brightness: 2.5, seconds: 0.12 },
  light: { reach: 1.1, intensity: 0.8 },
  trail: { seconds: 0.15, brightness: 0.85, from: 0.65, falloff: 2.5 },
};

/**
 * A blade landing: thin sparks flying off along the cut, short arcs crackling along it, a bright slash across the
 * machine, the machine flashing and the view shaken a little; the sweep lands bigger than the slash, and the slam
 * brought down with the blade bigger still, on each machine it hits, building as the punches do.
 */
export const BLADE_HIT: BladeHitLook = {
  sparks: 14, spread: 0.3, arcs: 3, slash: { length: 0.9, seconds: 0.09, width: 1.5 }, machineFlash: 1.2, shake: 0.12,
  growth: { slashA: 1, sweepB: 1.4, slam: 1.8 },
};
