/**
 * How U-7's armour shows its wear: `width` is how wide its cracks are, from a first hit to all but broken; past
 * `flakeFrom` worn, chips of its coating flake off, up to `flakeShare` of them by the time it breaks.
 */
export interface CrackLook {
  width: [number, number];
  flakeFrom: number;
  flakeShare: number;
}

/** How worn armour is drawn: how far it's `wear`ing through (0 whole, 1 broken), the share of chips `flake`d off, and its cracks' width. */
export interface WearMarks {
  wear: number;
  flake: number;
  crackWidth: number;
}

/**
 * How far armour is on, from 0 (bare) to 1 (fully on), `frameSeconds` after it was at `armour`, easing on over
 * `seconds` while it's `worn` and off as fast once it isn't.
 */
export function armourAfter(armour: number, worn: boolean, frameSeconds: number, seconds: number): number {
  const step = seconds > 0 ? frameSeconds / seconds : 1;
  return worn ? Math.min(1, armour + step) : Math.max(0, armour - step);
}

/** How armour with `left` of it left (1 whole, 0 broken) is drawn, written into `marks`. */
export function wearMarksOf(left: number, cracks: CrackLook, marks: WearMarks): WearMarks {
  const wear = 1 - Math.min(1, Math.max(0, left));
  marks.wear = wear;
  marks.flake = Math.max(0, (wear - cracks.flakeFrom) / (1 - cracks.flakeFrom)) * cracks.flakeShare;
  marks.crackWidth = cracks.width[0] + (cracks.width[1] - cracks.width[0]) * wear;
  return marks;
}
