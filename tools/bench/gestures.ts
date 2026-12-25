/** A point on the screen, in pixels. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * How two fingers moved from `before` to `after`: how much further apart they are (`scale`, above 1 spreading them),
 * and how far the point between them moved (`dx`, `dy`).
 */
export function pinchStep(
  before: readonly [ScreenPoint, ScreenPoint],
  after: readonly [ScreenPoint, ScreenPoint],
): { scale: number; dx: number; dy: number } {
  const apart = ([a, b]: readonly [ScreenPoint, ScreenPoint]) => Math.hypot(a.x - b.x, a.y - b.y);
  const middle = ([a, b]: readonly [ScreenPoint, ScreenPoint]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const was = apart(before);
  const from = middle(before);
  const to = middle(after);
  return { scale: was > 0 ? apart(after) / was : 1, dx: to.x - from.x, dy: to.y - from.y };
}

/** How much a wheel turn of `deltaY` pixels zooms: up (below 0) zooms in. */
export function wheelZoom(deltaY: number): number {
  return Math.exp(-deltaY * 0.0015);
}
