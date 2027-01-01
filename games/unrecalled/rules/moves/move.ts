import type { AbilityContext } from '../abilities';
import type { EnemyTurn } from '../enemy-brain';

/**
 * The one move a machine is in, as plain data on it (`Enemy.move`): what it's doing now, for how long, and what its
 * look plays. Nothing else decides while a move runs; once it ends, its kind's brain picks the next from the situation
 * then (`EnemyBrain.choose`).
 */
export interface Move {
  /** The move type that runs it, by name: a standard one (`standard-moves.ts`) or one of its brain's own. */
  type: string;
  /** What it's called, for its look and the tests: its type's name, or its own, such as `slash` for one blow of a run. */
  name: string;
  /** The clip it plays once over its length, by the look's name for it; null to show the base pose, idling or walking. */
  clip: string | null;
  /** With no clip, the pose its look holds, looped, in place of idling or walking, such as running flat out in a charge. */
  pose?: string;
  /** Seconds it has run. */
  seconds: number;
  /** Seconds it lasts; for an open-ended move, seconds until its next decision point. */
  length: number;
  /**
   * Open-ended, such as walking after its foe: it ends at its decision point, or sooner, the step its brain would pick
   * another move, so it never holds a machine up for long.
   */
  open: boolean;
  /** The game time it started at, so its look can tell it from the same move started afresh. */
  startedAt: number;
}

/**
 * What breaks a move from outside it, the only things that do: a stun (`stun`), a knock-back, on a kind that isn't
 * steady (`knockBack`), a big hit its brain's `hurt` says breaks it, such as at a boss's break points (`hit`), the fight
 * being over, the leash given up or no foe left (`fightOver`), the arena holding its machines (`held`), and death.
 */
export type BreakCause = 'stun' | 'knockBack' | 'hit' | 'fightOver' | 'held' | 'death';

/** How a move starts: what it's called, if not its type's name, the clip it plays, and its length, none if it's open-ended. */
export interface MoveStart {
  name?: string;
  clip: string | null;
  pose?: string;
  length?: number;
}

/**
 * A kind of move, as code: what it does as it starts and each step it runs. A new mechanic, such as a charge, an area
 * slam with its warning on the floor, or calling machines in, is a new move type its brain hands over in `moves` and
 * picks, with its numbers in its kind's content.
 */
export interface MoveType<Settings = unknown> {
  start(turn: EnemyTurn<Settings>): MoveStart;
  run(turn: EnemyTurn<Settings>, move: Move): void;
  /**
   * Whether it carries on through `cause` at this point of it, such as a leap's flight through a stun, or a boss's
   * swing past its break point; broken by every cause if not given. Death breaks every move.
   */
  holds?(move: Move, cause: BreakCause): boolean;
  /** As an outside event breaks it, such as a crouch broken off sending its signal. */
  broken?(hit: AbilityContext<Settings>, move: Move, cause: BreakCause): void;
}
