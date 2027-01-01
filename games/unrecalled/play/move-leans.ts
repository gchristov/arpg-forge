import type { Move } from '../rules/moves/move';

/**
 * How an actor leans forward into a move, by the clip its move plays, on top of the clip: to `lean` radians, coming in
 * from `rise[0]` to `rise[1]` of the way through its move and going back from `fall[0]` to `fall[1]`, such as a tall
 * machine bending into a cut so its blade comes down to a small foe.
 */
export interface MoveLean {
  lean: number;
  rise: readonly [number, number];
  fall: readonly [number, number];
}

/** How far an actor in `move` leans into it now, in radians, with `leans`, its look's; 0 for a move with none. */
export function moveLean(move: Move, leans: Readonly<Record<string, MoveLean>> | undefined): number {
  const look = move.clip === null ? undefined : leans?.[move.clip];
  if (!look || move.length <= 0) return 0;
  const share = move.seconds / move.length;
  return look.lean * Math.min(eased(share, look.rise), 1 - eased(share, look.fall));
}

/** How far `share` is through the span `[from, to]`, from 0 before it to 1 after it, easing in and out. */
function eased(share: number, [from, to]: readonly [number, number]): number {
  const t = Math.max(0, Math.min(1, (share - from) / (to - from || 1)));
  return t * t * (3 - 2 * t);
}
