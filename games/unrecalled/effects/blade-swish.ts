import type { Object3D } from 'three';
import { BladeTrail } from './blade-trail';
import type { ArmPoint } from './fist-glow';

/**
 * How a blade's swish looks: how long it fades over, how bright it is, from what share of the way up the blade to its
 * tip it's swept, and how steeply its light falls away inwards from the tip (`falloff`, as in `BladeTrail`).
 */
export interface SwishLook {
  seconds: number;
  brightness: number;
  from: number;
  falloff: number;
}

/** When a blow sweeps its swish: from `from` of the way into its wind-up to `after` seconds past the blow. */
export interface SwishWindow {
  from: number;
  after: number;
}

/** Whether a blow `seconds` in, landing `blowAt` seconds in, sweeps its swish now. */
export function sweepsNow(seconds: number, blowAt: number, window: SwishWindow): boolean {
  return seconds >= blowAt * window.from && seconds <= blowAt + window.after;
}

/**
 * The swish any blade leaves as it swings, following the blade as drawn: a ribbon (`BladeTrail`) from part of the way
 * up it to its tip, each blow sweeping a ribbon of its own that fades as the next begins. Made once, with the blade.
 */
export class BladeSwish {
  private readonly trail: BladeTrail;
  /** The blow the ribbon was last left by, so each blow's sweep starts a ribbon of its own. */
  private swept: unknown = null;
  private readonly inner: ArmPoint = { x: 0, y: 0, h: 0 };

  constructor(world: { add(object: Object3D): void }, private readonly look: SwishLook) {
    this.trail = new BladeTrail(world, look.seconds, look.falloff);
  }

  /**
   * Each frame the blade is out, from `base` to `tip`: `sweep` is the blow sweeping now, as anything that tells one
   * blow from the next, or null between blows; and the ribbon is aged and drawn in `colour`.
   */
  draw(frameSeconds: number, sweep: unknown, base: ArmPoint, tip: ArmPoint, colour: number): void {
    if (sweep !== this.swept) this.trail.break();
    this.swept = sweep;
    if (sweep !== null) {
      const along = this.look.from;
      const { inner } = this;
      inner.x = base.x + (tip.x - base.x) * along;
      inner.y = base.y + (tip.y - base.y) * along;
      inner.h = base.h + (tip.h - base.h) * along;
      this.trail.leave(inner, tip);
    }
    this.trail.update(frameSeconds, colour, this.look.brightness);
  }

  /** Each frame the blade isn't out: what's left of the ribbon fades. */
  fade(frameSeconds: number, colour: number): void {
    this.trail.update(frameSeconds, colour, this.look.brightness);
  }

  hide(): void {
    this.trail.hide();
  }
}
