/**
 * Brief stops of a game's clock, as a game asks for them, such as a freeze on a heavy blow. While one lasts, frames
 * pass no time: the rules don't step and nothing drawn moves on.
 */
export class Pause {
  private left = 0;
  /** All the time stopped so far, in seconds. */
  stoppedSeconds = 0;

  /** Stops time for `seconds` from now; a shorter stop doesn't cut short a longer one under way. */
  stopFor(seconds: number): void {
    this.left = Math.max(this.left, seconds);
  }

  /** How much of a frame of `frameSeconds` the game lives through: none while stopped, then whatever is left of it. */
  pass(frameSeconds: number): number {
    const stopped = Math.min(this.left, Math.max(frameSeconds, 0));
    this.left -= stopped;
    this.stoppedSeconds += stopped;
    return frameSeconds - stopped;
  }
}
