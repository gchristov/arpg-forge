import type { FistHit } from './combo';
import type { PunchImpactLook } from './punch-impact';

/**
 * How a machine is rocked by a hit, for the look only: a `flinch`, pushed a little along the blow and tilted away from
 * it; a `turn`, pushed and twisted away from the side the blow swept in from; or a `stagger`, pushed and tilted
 * further, back or forward however it faces, and held there longer.
 */
export type Reaction = 'flinch' | 'turn' | 'stagger';

/**
 * How one hit of the combo looks against the base look of a blow (`PUNCH_IMPACT` and `PUNCH_CHARGE`, which the panel's
 * Impact and Charge sliders and its Flash and Weight knobs move), each a multiple of it, so the hits build on one
 * another and everything the knobs do still carries over:
 *
 * - `domeSize`, `domeBrightness`: the dome of energy where it lands; the slam's dome is as wide as the area it hits at
 *   1, so its machines are all under it.
 * - `kick`, `shake`: the view's kick along the blow and its shake.
 * - `sparks`, `arcs` (the arcs and the strike bolts), `flash` (the machine's flash).
 * - `chargeGlow`, `chargeBrightness`: the fist's glow as it winds up, its size and its light, and how bright it is.
 * - `whiteness`: how white-hot the fist turns at full charge, from 0, its core's blue, to 1, white.
 * - `reaction`, `reactionStrength` (times the base look's `jolt`) and `reactionSeconds`: how the machine is rocked.
 */
export interface HitLook {
  domeSize: number;
  domeBrightness: number;
  kick: number;
  shake: number;
  sparks: number;
  arcs: number;
  flash: number;
  chargeGlow: number;
  chargeBrightness: number;
  whiteness: number;
  reaction: Reaction;
  reactionStrength: number;
  reactionSeconds: number;
}

/** The look of each hit of the fists; the blade's cuts are drawn by `blade-effects.ts`. */
export type HitLooks = Record<FistHit, HitLook>;

/** A blow of a hit landing on a machine: the base look of a blow, by the hit's own look. */
export function impactLookOf(base: PunchImpactLook, hit: HitLook): PunchImpactLook {
  return {
    domeSize: base.domeSize * hit.domeSize,
    domeBrightness: base.domeBrightness * hit.domeBrightness,
    strikes: base.strikes * hit.arcs,
    sparks: base.sparks * hit.sparks,
    arcs: base.arcs * hit.arcs,
    dust: base.dust,
    screenKick: base.screenKick * hit.kick,
    screenShake: base.screenShake * hit.shake,
    jolt: base.jolt * hit.reactionStrength,
    machineFlash: base.machineFlash * hit.flash,
  };
}

/** A hit's look for a swing's signal: its kind's, or the jab's for a signal with none, as with no combo. */
export const hitLookOf = (looks: HitLooks, kind: string | undefined): HitLook => looks[(kind ?? 'punch') as FistHit] ?? looks.punch;

/**
 * The fist's glow over a wind-up, from its start to the blow: how big it is across, in tiles, how bright, how far its
 * light reaches and how strong that is, each for a hit whose charge is 1 (the jab's), the size and reach scaled by its
 * `chargeGlow` and the brightness and light by its `chargeBrightness`; and from what share of the way it turns towards
 * its `whiteness`. At full charge the jab's matches Link's hand marking a machine.
 */
const FIST_GLOW = { size: [0.2, 0.7], brightness: [0.5, 1.2], reach: [0.5, 1.8], light: [0.4, 3], whiteFrom: 0.45 } as const;

/** How the fist glows at a moment of a wind-up. */
export interface FistGlowAt {
  size: number;
  brightness: number;
  reach: number;
  light: number;
  white: number;
}

/**
 * The fist's glow for `hit`, `charge` of the way (0 to 1) through its wind-up, its brightness and light times `shown`
 * (how much of it shows, with its flicker), and a surge of the `flicker` above 1 flashing it whiter; written into `out`.
 */
export function fistGlowAt(hit: HitLook, charge: number, shown: number, flicker: number, out: FistGlowAt): FistGlowAt {
  const at = (range: readonly [number, number]) => range[0] + (range[1] - range[0]) * charge;
  const hot = Math.max(0, (charge - FIST_GLOW.whiteFrom) / (1 - FIST_GLOW.whiteFrom));
  out.size = at(FIST_GLOW.size) * hit.chargeGlow;
  out.reach = at(FIST_GLOW.reach) * hit.chargeGlow;
  out.brightness = at(FIST_GLOW.brightness) * hit.chargeBrightness * shown;
  out.light = at(FIST_GLOW.light) * hit.chargeBrightness * shown;
  out.white = Math.min(1, hot * hot * hit.whiteness + Math.max(0, flicker - 1));
  return out;
}
