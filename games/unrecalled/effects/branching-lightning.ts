import type { Lightning } from './lightning';

/** How many levels of thinner branches a stroke sprouts. */
const BRANCH_DEPTH = 2;

/** A sphere strokes are kept inside, its middle `h` tiles up. */
export interface Bounds {
  x: number;
  y: number;
  h: number;
  radius: number;
}

/**
 * The EMP's lightning: strokes that sprout thinner, shorter branches partway along, which branch again, like real
 * lightning, made of the game's single strokes (`Lightning`).
 */
export class BranchingLightning {
  constructor(private readonly lightning: Lightning) {}

  /**
   * One stroke heading along (dx, dy, dh), a unit vector, from a point, `length` tiles long and `width` thick, striking
   * after `delay` seconds, with its branches; kept above the ground, and inside `bounds` if given.
   */
  branch(
    bounds: Bounds | null,
    x: number, y: number, h: number, dx: number, dy: number, dh: number,
    length: number, width: number, delay: number, colour: number, depth = 0,
  ): void {
    let ex = x + dx * length;
    let ey = y + dy * length;
    let eh = Math.max(0.05, h + dh * length);
    const reach = bounds ? Math.hypot(ex - bounds.x, ey - bounds.y, eh - bounds.h) : 0;
    if (bounds && reach > bounds.radius * 0.95) {
      const pull = (bounds.radius * 0.95) / reach;
      ex = bounds.x + (ex - bounds.x) * pull;
      ey = bounds.y + (ey - bounds.y) * pull;
      eh = Math.max(0.05, bounds.h + (eh - bounds.h) * pull);
    }
    const life = 0.18 + Math.random() * 0.16;
    this.lightning.strike(x, y, h, ex, ey, eh, colour, life, delay, width);
    if (depth >= BRANCH_DEPTH) return;
    const children = depth === 0 ? 1 + Math.floor(Math.random() * 2) : Math.random() < 0.5 ? 1 : 0;
    for (let k = 0; k < children; k++) {
      const t = 0.3 + Math.random() * 0.55;
      // Off at an angle from the parent, then renormalised.
      let cx = dx + (Math.random() - 0.5) * 1.6;
      let cy = dy + (Math.random() - 0.5) * 1.6;
      let ch = dh + (Math.random() - 0.3) * 0.8;
      const n = Math.hypot(cx, cy, ch) || 1;
      cx /= n;
      cy /= n;
      ch /= n;
      this.branch(bounds, x + (ex - x) * t, y + (ey - y) * t, h + (eh - h) * t, cx, cy, ch,
        length * (0.4 + Math.random() * 0.25), width * 0.6, delay + t * 0.04, colour, depth + 1);
    }
  }
}
