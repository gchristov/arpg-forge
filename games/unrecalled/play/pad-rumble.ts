import { rumble, stopRumble, type PadLike } from '../../../engine/input/gamepad';

/**
 * How the pad rumbles with each shake of the view, so a blow feels as hard as it looks: its strong (heavy) motor at
 * `strong` times the shake, its weak (buzzing) motor at `weak.least` plus `weak.perShake` times it, for
 * `seconds.least` plus `seconds.perShake` times it. A small hit is a light tick, U-7 hurt a thump, a finisher a burst.
 */
export interface RumbleFeel {
  strong: number;
  weak: { least: number; perShake: number };
  seconds: { least: number; perShake: number };
}

export const PAD_RUMBLE: RumbleFeel = {
  strong: 1.6,
  weak: { least: 0.25, perShake: 1.5 },
  seconds: { least: 0.06, perShake: 0.35 },
};

type Play = (pad: PadLike, strong: number, weak: number, seconds: number) => void;

/**
 * Rumbles the pad in use with the view's shakes, while `on`. A shake no stronger than the rumble still under way leaves
 * it be, so a flurry of small hits doesn't keep restarting it and a big one isn't cut short.
 */
export class PadRumble {
  on = true;
  private strength = 0;
  private until = 0;

  /** `pad` is the pad to rumble, or null while the player isn't playing on one. */
  constructor(
    private readonly feel: RumbleFeel,
    private readonly pad: () => PadLike | null,
    private readonly play: Play = rumble,
  ) {}

  /** Follows a shake of `amount` (1 at full strength) at `now`, in seconds. */
  shake(amount: number, now: number): void {
    const pad = this.pad();
    if (!this.on || !pad || amount <= 0) return;
    if (now < this.until && amount <= this.strength) return;
    const { strong, weak, seconds } = this.feel;
    const lasts = seconds.least + seconds.perShake * amount;
    this.strength = amount;
    this.until = now + lasts;
    this.play(pad, strong * amount, weak.least + weak.perShake * amount, lasts);
  }

  /** Stops any rumble under way, such as when the page is hidden or rumble is turned off. */
  stop(): void {
    this.until = 0;
    const pad = this.pad();
    if (pad) stopRumble(pad);
  }
}
