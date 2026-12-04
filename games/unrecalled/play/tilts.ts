/**
 * Actors rocked by a hit, for the look only: each leans forward (or back, below 0) by an angle for a moment, then
 * stands straight again; its figure's animator eases it into the lean and out. The rules never see it.
 */
export class Tilts {
  private readonly tilts = new Map<number, { radians: number; left: number }>();

  /** Leans the actor `id` by `radians` for `seconds`; a new tilt takes over from one under way. */
  tilt(id: number, radians: number, seconds: number): void {
    this.tilts.set(id, { radians, left: seconds });
  }

  advance(frameSeconds: number): void {
    for (const [id, tilt] of this.tilts) {
      tilt.left -= frameSeconds;
      if (tilt.left <= 0) this.tilts.delete(id);
    }
  }

  /** How far the actor `id` leans now. */
  of(id: number): number {
    return this.tilts.get(id)?.radians ?? 0;
  }
}
