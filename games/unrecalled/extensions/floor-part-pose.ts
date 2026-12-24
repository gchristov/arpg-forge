import type { FloorPart, PartRules } from './parts';

/**
 * How a part lying on the floor moves, in tiles, seconds and times a second, so it reads as an item to pick up:
 *
 * - `hover`: it floats `height` up, bobbing `bob` up and down `bobHz` times a second.
 * - `spinHz`: it turns round this many times a second.
 * - `fall`: as it's thrown, it falls from `height` above its hover over the time it takes to land (the rules'
 *   `settleSeconds`).
 * - `fadeSeconds`: it fades out over the last of its time on the floor (the rules' `seconds`).
 */
export interface FloorPartMotion {
  hover: { height: number; bob: number; bobHz: number };
  spinHz: number;
  fall: { height: number };
  fadeSeconds: number;
}

/** Where a part on the floor is drawn: `height` tiles up, turned `turn` radians round, and `shown` (1 to 0) faded in. */
export interface FloorPartPose {
  height: number;
  turn: number;
  shown: number;
}

/** Each part bobs and turns its own way, by its id, this many radians on from the last, so parts don't move in step. */
const GOLDEN_ANGLE = 2.39996;

/**
 * How `part` is drawn at `now` on the rules' clock and `seconds` on the render clock, which keeps it bobbing and turning
 * smoothly between steps; into `out`.
 */
export function floorPartPose(
  part: Pick<FloorPart, 'id' | 'droppedAt'>,
  now: number,
  seconds: number,
  motion: FloorPartMotion,
  rules: Pick<PartRules, 'seconds' | 'settleSeconds'>,
  out: FloorPartPose,
): FloorPartPose {
  const age = now - part.droppedAt;
  const phase = part.id * GOLDEN_ANGLE;
  const landed = rules.settleSeconds > 0 ? Math.min(1, age / rules.settleSeconds) : 1;
  const { hover } = motion;
  out.height = hover.height + hover.bob * Math.sin(seconds * hover.bobHz * Math.PI * 2 + phase) + motion.fall.height * (1 - landed * landed);
  out.turn = phase + seconds * motion.spinHz * Math.PI * 2;
  out.shown = motion.fadeSeconds > 0 ? Math.min(1, Math.max(0, (rules.seconds - age) / motion.fadeSeconds)) : age < rules.seconds ? 1 : 0;
  return out;
}
