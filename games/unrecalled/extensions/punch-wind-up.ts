import type { SimEvent } from '../rules/state';
import { isPunch, SWING_SIGNALS } from './basic-attack';

/** After a blow that hits nothing, or a swing cut short, the glow dies away over this many seconds. */
const FADE_SECONDS = 0.08;

/**
 * How far U-7's fist has charged as it winds up its punch, for the look only: from the swing's signal
 * (`basic-attack.ts`'s `swung`, with its wind-up's seconds), the charge grows from 0 to 1 over the wind-up. As the blow
 * lands the glow is gone at once, into the impact's burst; a blow that hits nothing, or a swing cut short, lets it die
 * away fast.
 */
export class PunchWindUp {
  private seconds = 0;
  private age = 0;
  private charging = false;
  private fadeLeft = 0;

  /** `heroId` is U-7's; only its swings wind up. */
  constructor(private readonly heroId: number) {}

  react(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if (e.name === SWING_SIGNALS.swung && e.actorId === this.heroId && isPunch(e) && (e.seconds ?? 0) > 0) {
        this.seconds = e.seconds!;
        this.age = 0;
        this.charging = true;
        this.fadeLeft = 0;
      } else if (e.name === SWING_SIGNALS.landed && this.charging) {
        this.charging = false;
        this.fadeLeft = 0;
      } else if (e.name === SWING_SIGNALS.missed) this.cancel();
    }
  }

  /** The swing ended before its blow, such as by a dash: the glow dies away. */
  cancel(): void {
    if (!this.charging) return;
    this.charging = false;
    this.fadeLeft = FADE_SECONDS;
  }

  advance(frameSeconds: number): void {
    if (this.charging) this.age = Math.min(this.seconds, this.age + frameSeconds);
    else this.fadeLeft = Math.max(0, this.fadeLeft - frameSeconds);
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
