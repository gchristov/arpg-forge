import type { HitKind } from '../extensions/combo';
import type { HitClip } from '../extensions/hit-clips';
import type { PunchImpactLook } from '../extensions/punch-impact';
import type { SlamLook } from '../extensions/slam-effects';
import { PUNCH_CLIP_IMPACT, PUNCH_IMPACT } from './look';

/**
 * U-7's clip for each hit of its combo, and how far into it the blow lands, as a share of it. Each moment was measured
 * as the punch's was (`PUNCH_CLIP_IMPACT`): playing the clip from `hero.glb` headless, sampled 120 times along it, for
 * where `hand_r` (the hook and the slam are swung with the right) is furthest ahead of `spine_02` along the way the
 * model faces, or for the slam, where the hand comes down lowest at the end of its overhead swing.
 *
 * - `Melee_Hook`: the right hand furthest ahead 0.268 s into its 0.467 s.
 * - `Sword_Regular_C`, swung bare-handed: the overhead slam's downstroke, the hand dropping from 1.64 high at 0.60 s to 0.63 at 0.68 s,
 *   still 0.58 ahead, of its 2 s; an earlier swing at 0.2 s is the leap's lead-in.
 */
export const HIT_CLIPS: Record<HitKind, HitClip> = {
  punch: { clip: 'Punch', impact: PUNCH_CLIP_IMPACT },
  hook: { clip: 'Melee_Hook', impact: 0.268 / 0.467, recovery: 'Melee_Hook_Rec' },
  slam: { clip: 'Sword_Regular_C', impact: 0.68 / 2 },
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
 * The slam landing: a dome of energy in U-7's core colour, as big as the slam's reach so it covers every machine it hits,
 * a wide ring of dust and a strong shake.
 */
export const SLAM: SlamLook = {
  domeBrightness: 1.5, seconds: 0.4, light: 1.7, dust: 4.2, dustThickness: 1.6, dustSeconds: 0.8,
  screenKick: 0.16, screenShake: 0.45, bolts: 6,
};
