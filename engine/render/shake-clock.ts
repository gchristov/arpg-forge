/**
 * When a shake picks its next random offset: `rate` times a second, whatever the frame rate, so how fast something
 * shakes is the game's choice rather than the display's. Each offset is held until the frame nearest its turn ends.
 */
export class ShakeClock {
  private wait = 0;

  constructor(private readonly rate: number) {}

  /** Moves on by a frame; true when this frame shows a new offset. */
  tick(frameSeconds: number): boolean {
    this.wait -= frameSeconds;
    // Within half a frame of its turn counts as due, so at a frame rate equal to `rate` every frame shakes despite
    // small differences between frame times.
    if (this.wait > frameSeconds / 2) return false;
    this.wait = Math.max(0, this.wait + 1 / this.rate);
    return true;
  }

  /** Starts over, so the next shake shows a new offset straight away. */
  reset(): void {
    this.wait = 0;
  }
}
