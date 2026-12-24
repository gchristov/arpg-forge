import type { Vec2 } from '../../../engine/core/math';

/**
 * Actors twisted round by a hit, for the look only: each is drawn turned by an angle at once, easing back to the way
 * it faces over `seconds`. The rules never see it.
 */
export class Twists {
  private readonly twists = new Map<number, { radians: number; left: number; seconds: number }>();
  private readonly facing: Vec2 = { x: 0, y: 0 };

  /**
   * Twists the actor `id` `radians` round, easing back over `seconds`: above 0 the way that turns its front to its
   * left; a new twist takes over from one under way.
   */
  twist(id: number, radians: number, seconds: number): void {
    if (seconds <= 0) return;
    this.twists.set(id, { radians, left: seconds, seconds });
  }

  advance(frameSeconds: number): void {
    for (const [id, twist] of this.twists) {
      twist.left -= frameSeconds;
      if (twist.left <= 0) this.twists.delete(id);
    }
  }

  /** How far the actor `id` is twisted now, in radians. */
  of(id: number): number {
    const twist = this.twists.get(id);
    return twist ? twist.radians * (twist.left / twist.seconds) ** 2 : 0;
  }

  /**
   * The way the actor `id` is drawn facing when it faces (`x`, `y`) on the ground, turned by its twist; written into a
   * shared vector. An actor drawn facing (`x`, `y`) turns its front `atan2(x, y)` round, so its left is (`y`, `-x`).
   */
  turned(id: number, x: number, y: number): Vec2 {
    const radians = this.of(id);
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    this.facing.x = x * cos + y * sin;
    this.facing.y = y * cos - x * sin;
    return this.facing;
  }
}
