/**
 * How a flying machine comes down as it dies, for the look only: it drops from where it floated to the floor over
 * `seconds`, speeding up as a falling thing does, and tips over by `tip` radians as it goes, lying tipped. Its landing
 * shows only within `landingWindow` seconds of touching down.
 */
export interface FallLook {
  seconds: number;
  tip: number;
  landingWindow: number;
  /** As it lands: a ring of dust `dustSize` across in `dustColour` over `dustSeconds`, and `shards` more pieces off it. */
  dustSize: number;
  dustColour: number;
  dustSeconds: number;
  shards: number;
}

const fallShare = (look: FallLook, deadFor: number): number => Math.min(1, Math.max(0, deadFor / look.seconds));

/** How high a machine that floated `height` tiles up is `deadFor` seconds after dying. */
export const fallLift = (look: FallLook, height: number, deadFor: number): number => {
  const share = fallShare(look, deadFor);
  return height * (1 - share * share);
};

/** How far a falling machine has tipped over `deadFor` seconds after dying, in radians. */
export const fallLean = (look: FallLook, deadFor: number): number => look.tip * fallShare(look, deadFor);

/**
 * Whether a machine `deadFor` seconds dead has touched down lately enough to show its landing; a wreck lying longer
 * than `landingWindow` has long been down, such as one on a level shown afresh.
 */
export const justLanded = (look: FallLook, deadFor: number): boolean =>
  deadFor >= look.seconds && deadFor < look.seconds + look.landingWindow;
