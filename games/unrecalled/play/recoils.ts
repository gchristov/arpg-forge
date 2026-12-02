import type { Vec2 } from '../../../engine/core/math';

interface Recoil {
  x: number;
  y: number;
  left: number;
}

/**
 * Actors thrown back by a hit, for the look only: each is drawn pushed off where it stands, springing back over
 * `seconds`. The rules never see it.
 */
export class Recoils {
  private readonly recoils = new Map<number, Recoil>();
  private readonly at: Vec2 = { x: 0, y: 0 };

  constructor(private readonly seconds: number) {}

  /** Throws the actor `id` `tiles` along (dx, dy); a new throw takes over from one under way. */
  throw(id: number, dx: number, dy: number, tiles: number): void {
    const length = Math.hypot(dx, dy) || 1;
    const recoil = this.recoils.get(id) ?? { x: 0, y: 0, left: 0 };
    recoil.x = (dx / length) * tiles;
    recoil.y = (dy / length) * tiles;
    recoil.left = this.seconds;
    this.recoils.set(id, recoil);
  }

  advance(frameSeconds: number): void {
    for (const [id, recoil] of this.recoils) {
      recoil.left -= frameSeconds;
      if (recoil.left <= 0) this.recoils.delete(id);
    }
  }

  /** How far the actor `id` is pushed off where it stands now, easing back to nothing; written into a shared vector. */
  offset(id: number): Vec2 {
    const recoil = this.recoils.get(id);
    const share = recoil ? (recoil.left / this.seconds) ** 2 : 0;
    this.at.x = (recoil?.x ?? 0) * share;
    this.at.y = (recoil?.y ?? 0) * share;
    return this.at;
  }
}
