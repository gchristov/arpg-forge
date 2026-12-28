import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';
import { COMBO_SIGNALS, type FistHit } from './combo';
import { LINK_SIGNALS } from './link';

/** After a blow that hits nothing, or a swing cut short, the glow dies away over this many seconds. */
const FADE_SECONDS = 0.08;

/**
 * A fist a blow winds up in: its hand's and forearm's bones by name, and the hit it charges for, whose look
 * (`hit-looks.ts`) says how big, bright and hot its glow grows.
 */
export interface Fist {
  hand: string;
  elbow: string;
  hit: FistHit;
}

/**
 * The fist each hit charges as it winds up: the punch the left, as its `Punch` clip jabs; the hook the right; and the
 * slam the right, the hand its clip brings down. The blade's hits charge no fist. A swing's signal with no kind is the
 * punch's, as with no combo.
 */
export const FISTS: Record<FistHit, Fist> = {
  punch: { hand: 'hand_l', elbow: 'lowerarm_l', hit: 'punch' },
  hook: { hand: 'hand_r', elbow: 'lowerarm_r', hit: 'hook' },
  slam: { hand: 'hand_r', elbow: 'lowerarm_r', hit: 'slam' },
};

/** The fist a swing's signal winds up, or null for a hit of the blade or a spent jab, which has no charge to wind up. */
export const fistOf = (signal: { kind?: string; blade?: boolean; spent?: boolean }): Fist | null =>
  signal.blade || signal.spent ? null : FISTS[(signal.kind ?? 'punch') as FistHit] ?? null;

/**
 * The fist a signal starts U-7 (`heroId`) winding up, over the signal's `seconds`: a swing of a fist, or Link, which
 * drives in the left hand, the punch's fist. Null for any other signal, or one with no wind-up.
 */
export function windingFist(e: Extract<SimEvent, { type: 'Signal' }>, heroId: number): Fist | null {
  if (e.actorId !== heroId || (e.seconds ?? 0) <= 0) return null;
  if (e.name === SWING_SIGNALS.swung) return fistOf(e);
  return e.name === LINK_SIGNALS.started ? FISTS.punch : null;
}

/**
 * Whether a signal says a charged fist struck: a blow landing on a machine, the slam coming down, or Link's hand going
 * into a core.
 */
export const fistStruck = (name: string): boolean =>
  name === SWING_SIGNALS.landed || name === COMBO_SIGNALS.slammed || name === LINK_SIGNALS.handIn;

/**
 * How far U-7's fist has charged as it winds up a blow of the fist (`FISTS`), or Link's drive, for the look only: from
 * the swing's signal (`basic-attack.ts`'s `swung`, with its wind-up's seconds) or Link's `linkStarted` (with the seconds
 * until its hand goes in), the charge grows from 0 to 1 over the wind-up. As the blow lands, or the hand goes in, the
 * glow is gone at once, into the impact's burst; a blow that hits nothing, or a swing cut short, lets it die away fast.
 */
export class PunchWindUp {
  private seconds = 0;
  private age = 0;
  private charging = false;
  private fadeLeft = 0;
  private winding: Fist | null = null;

  /** `heroId` is U-7's; only its swings wind up. */
  constructor(private readonly heroId: number) {}

  react(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      const fist = windingFist(e, this.heroId);
      if (fist) {
        this.seconds = e.seconds!;
        this.age = 0;
        this.charging = true;
        this.fadeLeft = 0;
        this.winding = fist;
      } else if (fistStruck(e.name) && this.charging) {
        this.charging = false;
        this.fadeLeft = 0;
      } else if (e.name === SWING_SIGNALS.missed) this.cancel();
    }
  }

  /** The swing ended before its blow: the glow dies away. */
  cancel(): void {
    if (!this.charging) return;
    this.charging = false;
    this.fadeLeft = FADE_SECONDS;
  }

  advance(frameSeconds: number): void {
    if (this.charging) this.age = Math.min(this.seconds, this.age + frameSeconds);
    else this.fadeLeft = Math.max(0, this.fadeLeft - frameSeconds);
  }

  /** The fist winding up, or last wound up while its glow dies away; null before any. */
  get fist(): Fist | null {
    return this.winding;
  }

  /** Whether a wind-up is charging now. */
  get windingUp(): boolean {
    return this.charging;
  }

  /** How far through its wind-up the fist is, from 0 to 1, where it stays as its glow dies away. */
  get charge(): number {
    return this.seconds > 0 ? this.age / this.seconds : 0;
  }

  /** How much of the glow shows, 1 while charging, falling to 0 as it dies away, and 0 once the blow has landed. */
  get shown(): number {
    return this.charging ? 1 : this.fadeLeft / FADE_SECONDS;
  }
}
