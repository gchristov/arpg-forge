import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';
import { COMBO_SIGNALS } from './combo';
import { fistStruck, windingFist, type Fist } from './punch-wind-up';
import type { Point } from './forked-lightning';

/**
 * How U-7's fist crackles with electric charge as it winds up a blow, for the look only; each at 0 is off:
 *
 * - `fistGlow`: how bright Link's glow over the fist and forearm burns as it winds up (`swing-effects.ts`), 1 at its
 *   look's own.
 * - `arcs`: how many arcs crackle round the fist and forearm at full charge; fewer, and shorter, as it starts.
 * - `arcLength`: how far an arc at full charge jumps, in tiles.
 * - `flicker`: how unsteady the fist's glow is, from 0 (a smooth glow) to 1.
 * - `windUpSparks`: how many sparks spit off the fist over a whole wind-up, most of them towards the blow.
 * - `discharge`: how bright the bolt is that the charge goes into the machine with as the blow lands, or into the
 *   ground as the slam comes down.
 */
export interface PunchChargeLook {
  fistGlow: number;
  arcs: number;
  arcLength: number;
  flicker: number;
  windUpSparks: number;
  discharge: number;
}

/** Arcs are laid afresh this often, in seconds, each living a little longer so they overlap and never all go dark. */
const ARC_REFRESH = 0.05;
const ARC_LIFE = ARC_REFRESH * 1.4;
/** As a wind-up starts, this share of its arcs crackle, this share of their length. */
const FIRST_ARCS = 0.2;
const FIRST_LENGTH = 0.35;
/** Arcs are thin, and this share of them jump out of the fist into the air; the rest jump along the arm. */
const ARC_WIDTH: [number, number] = [0.5, 0.9];
/** Arcs out into the air leave from this far out from the middle of the fist, in tiles. */
const FIST_SKIN = 0.08;
const INTO_AIR = 0.55;
/** Arcs along the arm start on its last part, from this share of the way from the elbow. */
const ARM_FROM = 0.35;
/** The glow's flicker holds each brightness this long, so it's as unsteady at any frame rate. */
const FLICKER_HOLD = 0.03;
/** Most of the time the glow dips by up to `dip` of itself; now and then (`surgeChance`) it surges by up to `surge`. */
const FLICKER = { dip: 0.7, surge: 0.4, surgeChance: 0.2 };
/**
 * The discharge bolt goes this far into the machine past the point struck, at the fist's height, for this long; the
 * slam's goes into the floor where it comes down, to this height.
 */
const DISCHARGE = { depth: 0.3, height: 0.65, seconds: 0.14, floor: 0.02 };
/** A charge that fizzles out spits this share of a wind-up's sparks, at least `least`, and this many short arcs. */
const FIZZLE = { sparks: 0.6, least: 3, arcs: 4, length: 0.6, seconds: 0.1 };

/** What a charging fist is drawn with: Unrecalled's lightning, sparks and sounds, or a test's stand-ins. */
export interface ChargeDrawing {
  /** A short arc from one point to another, `width` thick, for `seconds`. */
  arc(from: Point, to: Point, seconds: number, width: number): void;
  /** `count` sparks spat out every way from a point. */
  sparks(at: Point, count: number): void;
  /** The charge going into a machine: a bolt from the fist to a point inside it, at `brightness`, for `seconds`. */
  bolt(from: Point, to: Point, brightness: number, seconds: number): void;
  /** The crackle of a charge fizzling out. */
  fizzled(): void;
}

/** How many arcs crackle round the fist `charge` of the way through its wind-up, with `full` at full charge. */
export function chargeArcs(charge: number, full: number): number {
  if (full <= 0) return 0;
  return Math.max(1, Math.round(full * (FIRST_ARCS + (1 - FIRST_ARCS) * clamp01(charge))));
}

/** How far an arc jumps `charge` of the way through the wind-up, in tiles, with `full` at full charge. */
export function chargeArcLength(charge: number, full: number): number {
  return full * (FIRST_LENGTH + (1 - FIRST_LENGTH) * clamp01(charge));
}

/**
 * The glow's brightness as a share of its steady brightness, for an unsteadiness of `flicker` (0 to 1) and a `roll`
 * from 0 to 1: mostly a little dimmer, sometimes a surge brighter, always within `flickerBounds`.
 */
export function chargeFlicker(flicker: number, roll: number): number {
  const f = clamp01(flicker);
  const r = clamp01(roll);
  if (r < FLICKER.surgeChance) return 1 + f * FLICKER.surge * (r / FLICKER.surgeChance);
  return 1 - f * FLICKER.dip * ((r - FLICKER.surgeChance) / (1 - FLICKER.surgeChance));
}

/** The dimmest and brightest a glow of `flicker` gets, as shares of its steady brightness. */
export function flickerBounds(flicker: number): [number, number] {
  const f = clamp01(flicker);
  return [1 - f * FLICKER.dip, 1 + f * FLICKER.surge];
}

/**
 * U-7's fist crackling with electric charge as it winds up a blow, or Link's drive (`punch-wind-up.ts` says how far,
 * and which signals start and land it): short arcs jumping
 * along the forearm and fist and out into the air round it, laid afresh every few frames and more and longer as it
 * charges; sparks spitting off it, most towards the blow; and an unsteady flicker for its glow. As the blow lands the
 * charge goes into each machine struck as a bolt, or the slam's into the ground in the middle of its dome; a blow that hits nothing, or a swing cut short, lets it fizzle out
 * with a spit of sparks and a crackle. `random` gives numbers from 0 to 1, the look's own, never the rules'.
 */
export class PunchCharge {
  private charged: Fist | null = null;
  private sparksOwed = 0;
  private lastCharge = 0;
  private sinceArcs = Infinity;
  private sinceFlicker = Infinity;
  private flickered = 1;
  private readonly from: Point = { x: 0, y: 0, h: 0 };
  private readonly to: Point = { x: 0, y: 0, h: 0 };

  /** `heroId` is U-7's; only its swings charge. */
  constructor(
    private readonly heroId: number,
    private readonly look: PunchChargeLook,
    private readonly drawing: ChargeDrawing,
    private readonly random: () => number,
  ) {}

  /**
   * The swing's signals, with `locate` finding where a fist is now, or null if it can't be found: each discharge or
   * fizzle comes from the fist charged for that blow, even when the next swing's signal, for the other fist, comes in
   * the same frame.
   */
  react(events: readonly SimEvent[], locate: (fist: Fist) => Point | null): void {
    // The fist whose blow landed in these signals, which discharges into every machine it lands on, unless it slammed,
    // its charge gone into the ground.
    let discharging: Fist | null = null;
    let grounded = false;
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      const fist = windingFist(e, this.heroId);
      if (fist || (e.name === SWING_SIGNALS.swung && e.actorId === this.heroId)) {
        discharging = null;
        grounded = false;
        if (fist) this.begin(fist);
      } else if (fistStruck(e.name)) {
        discharging = this.charged ?? discharging;
        this.charged = null;
        const at = discharging && locate(discharging);
        if (e.name === COMBO_SIGNALS.slammed) {
          grounded = true;
          if (at) this.groundDischarge(at, e.x, e.y);
        } else if (at && !grounded) this.discharge(at, e.x, e.y, e.dirX ?? 0, e.dirY ?? 0);
      } else if (e.name === SWING_SIGNALS.missed && this.charged) this.cancel(locate(this.charged));
    }
  }

  /** `fist` starts charging, such as for a blow of the game's own outside the swing's signals, like the palm blast. */
  begin(fist: Fist): void {
    this.charged = fist;
    this.sparksOwed = 0;
    this.lastCharge = 0;
    this.sinceArcs = Infinity;
  }

  /** The charge is let go of without a discharge or a fizzle, such as into a palm blast's bolt. */
  end(): void {
    this.charged = null;
  }

  /** The swing ended before its blow: the charge fizzles out. */
  cancel(fist: Point | null): void {
    if (!this.charged) return;
    this.charged = null;
    const { look, drawing } = this;
    drawing.fizzled();
    if (!fist) return;
    drawing.sparks(fist, Math.max(FIZZLE.least, Math.round(look.windUpSparks * FIZZLE.sparks)));
    for (let k = 0; look.arcs > 0 && k < FIZZLE.arcs; k++) this.arcFrom(fist, look.arcLength * FIZZLE.length, FIZZLE.seconds);
  }

  /**
   * One frame of the fist charging, `charge` of the way through its wind-up, with the fist and the elbow where they
   * are now.
   */
  crackle(frameSeconds: number, charge: number, fist: Point, elbow: Point): void {
    if (!this.charged) return;
    const { look, drawing } = this;
    const k = clamp01(charge);
    // Owed in step with the charge squared, so they come thicker towards the blow and add up to the look's count.
    this.sparksOwed += look.windUpSparks * (k * k - this.lastCharge * this.lastCharge);
    this.lastCharge = k;
    // Nudged, so a sum that adds up to a whole count in rounding still spits its last spark.
    const spat = Math.floor(this.sparksOwed + 1e-9);
    if (spat > 0) {
      drawing.sparks(fist, spat);
      this.sparksOwed -= spat;
    }
    this.sinceArcs += frameSeconds;
    if (this.sinceArcs >= ARC_REFRESH) {
      this.sinceArcs = 0;
      const length = chargeArcLength(k, look.arcLength);
      const count = chargeArcs(k, look.arcs);
      // At a low frame rate an arc lasts past the next frame, or it would be gone before it's drawn.
      const life = Math.max(ARC_LIFE, frameSeconds * 1.5);
      for (let n = 0; n < count; n++) {
        if (this.random() < INTO_AIR) this.arcFrom(fist, length, life);
        else this.arcAlong(fist, elbow, length, life);
      }
    }
  }

  /** How bright the fist's glow is this frame, as a share of its steady brightness. */
  flicker(frameSeconds: number): number {
    this.sinceFlicker += frameSeconds;
    if (this.sinceFlicker >= FLICKER_HOLD) {
      this.sinceFlicker = 0;
      this.flickered = chargeFlicker(this.look.flicker, this.random());
    }
    return this.flickered;
  }

  private discharge(fist: Point, x: number, y: number, dirX: number, dirY: number): void {
    if (this.look.discharge <= 0) return;
    this.to.x = x + dirX * DISCHARGE.depth;
    this.to.y = y + dirY * DISCHARGE.depth;
    this.to.h = DISCHARGE.height;
    this.drawing.bolt(fist, this.to, this.look.discharge, DISCHARGE.seconds);
  }

  /** The slam's charge going into the floor at (x, y), the middle of its dome. */
  private groundDischarge(fist: Point, x: number, y: number): void {
    if (this.look.discharge <= 0) return;
    this.to.x = x;
    this.to.y = y;
    this.to.h = DISCHARGE.floor;
    this.drawing.bolt(fist, this.to, this.look.discharge, DISCHARGE.seconds);
  }

  /** An arc from the fist's skin out into the air round it, up to `length` long. */
  private arcFrom(fist: Point, length: number, seconds: number): void {
    const { from, to, random } = this;
    // A random way on a sphere, so arcs leave every way, up and down too.
    const around = random() * Math.PI * 2;
    const up = random() * 2 - 1;
    const flat = Math.sqrt(1 - up * up);
    const wayX = Math.cos(around) * flat;
    const wayY = Math.sin(around) * flat;
    // Leaving from its skin, so they show outside its glow, and bending a little off the way out.
    from.x = fist.x + wayX * FIST_SKIN;
    from.y = fist.y + wayY * FIST_SKIN;
    from.h = fist.h + up * FIST_SKIN;
    const reach = length * (0.5 + 0.5 * random());
    const bend = reach * 0.4;
    to.x = from.x + wayX * reach + (random() - 0.5) * bend;
    to.y = from.y + wayY * reach + (random() - 0.5) * bend;
    to.h = Math.max(0.05, from.h + up * reach + (random() - 0.5) * bend);
    this.drawing.arc(from, to, seconds, this.width());
  }

  /** An arc jumping along the forearm and fist, between two points on it no further apart than `length`. */
  private arcAlong(fist: Point, elbow: Point, length: number, seconds: number): void {
    const { from, to, random } = this;
    const t = ARM_FROM + (1 - ARM_FROM) * random();
    onArm(from, elbow, fist, t, (random() - 0.5) * length * 0.3, (random() - 0.5) * length * 0.3);
    const armLength = Math.hypot(fist.x - elbow.x, fist.y - elbow.y, fist.h - elbow.h) || 1;
    const jump = (random() < 0.5 ? -1 : 1) * (length / armLength) * (0.4 + 0.6 * random());
    onArm(to, elbow, fist, clamp01(t + jump), (random() - 0.5) * length * 0.5, (random() - 0.5) * length * 0.5);
    this.drawing.arc(from, to, seconds, this.width());
  }

  private width(): number {
    return ARC_WIDTH[0] + (ARC_WIDTH[1] - ARC_WIDTH[0]) * this.random();
  }
}

/** Sets `out` to `t` of the way from the elbow to the fist, pushed `side` across the ground and `lift` up. */
function onArm(out: Point, elbow: Point, fist: Point, t: number, side: number, lift: number): void {
  out.x = elbow.x + (fist.x - elbow.x) * t + side;
  out.y = elbow.y + (fist.y - elbow.y) * t - side;
  out.h = elbow.h + (fist.h - elbow.h) * t + lift;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
