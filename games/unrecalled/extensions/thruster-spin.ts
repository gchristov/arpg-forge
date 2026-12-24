/**
 * How U-7's thruster fans turn and burn, for the look only: their blades turn `idleSpin` times a second while U-7 isn't
 * dashing and `dashSpin` while it is, easing from one to the other, closing `1 - e^(-spinEase × seconds)` of the gap in
 * that many seconds, whatever the frame rate; their exhaust burns at full while it dashes and dies away over
 * `exhaustSeconds` after.
 */
export interface ThrusterMotion {
  idleSpin: number;
  dashSpin: number;
  spinEase: number;
  exhaustSeconds: number;
}

/** How fast the blades turn, in turns a second, `frameSeconds` after turning at `spin`. */
export function easedSpin(spin: number, dashing: boolean, frameSeconds: number, motion: ThrusterMotion): number {
  const target = dashing ? motion.dashSpin : motion.idleSpin;
  return target + (spin - target) * Math.exp(-motion.spinEase * frameSeconds);
}

/** How strongly the exhaust burns, from 0 to 1, `frameSeconds` after burning at `level`: only from a dash. */
export function exhaustAfter(level: number, dashing: boolean, frameSeconds: number, motion: ThrusterMotion): number {
  if (dashing) return 1;
  return motion.exhaustSeconds > 0 ? Math.max(0, level - frameSeconds / motion.exhaustSeconds) : 0;
}
