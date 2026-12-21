import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS } from './combo';

/** The blade is fully out by this share of the wind-up it comes out in, a moment before the blow. */
const OUT_BY = 0.85;

/**
 * How far U-7's plasma blade is out, for the look only, from the rules' `bladeOut` and `bladeIn` signals: it comes out
 * over `outSeconds` with a flash, or sooner if the wind-up it comes out in (the signal's `seconds`) is too short to
 * have it out by the blow, and folds back in over `inSeconds`, keeping the reach it came out with (the signal's
 * `scale`) as it folds.
 */
export class BladeSnap {
  private target = 0;
  private outReach = 1;
  private outFor = 0;
  private shown = 0;
  private flashLeft = 0;

  /** `heroId` is U-7's; only its blade snaps. */
  constructor(
    private readonly heroId: number,
    private readonly outSeconds: number,
    private readonly inSeconds: number,
    private readonly flashSeconds: number,
  ) {}

  /** Whether the blade snapped out or folded in in these signals: 'out', 'in' or null. */
  react(events: readonly SimEvent[]): 'out' | 'in' | null {
    let changed: 'out' | 'in' | null = null;
    for (const e of events) {
      if (e.type !== 'Signal' || e.actorId !== this.heroId) continue;
      if (e.name === COMBO_SIGNALS.bladeOut) {
        this.target = 1;
        this.outFor = e.seconds !== undefined ? Math.min(this.outSeconds, e.seconds * OUT_BY) : this.outSeconds;
        this.flashLeft = this.flashSeconds;
        this.outReach = e.scale ?? 1;
        changed = 'out';
      } else if (e.name === COMBO_SIGNALS.bladeIn) {
        this.target = 0;
        changed = 'in';
      }
    }
    return changed;
  }

  advance(frameSeconds: number): void {
    const seconds = this.target > this.shown ? this.outFor : this.inSeconds;
    const step = seconds > 0 ? frameSeconds / seconds : 1;
    this.shown = this.target > this.shown ? Math.min(this.target, this.shown + step) : Math.max(this.target, this.shown - step);
    this.flashLeft = Math.max(0, this.flashLeft - frameSeconds);
  }

  /** How far out the blade is, from 0 (folded away) to 1, shooting out fast and slowing as it locks. */
  get extension(): number {
    return 1 - (1 - this.shown) ** 3;
  }

  /** How far the blade reaches against its usual length, as it last came out. */
  get reach(): number {
    return this.outReach;
  }

  /** How bright the snap's flash is, from 1 as it snaps out to 0. */
  get flash(): number {
    return this.flashSeconds > 0 ? this.flashLeft / this.flashSeconds : 0;
  }
}
