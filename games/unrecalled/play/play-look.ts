import type { ActorLook, Look } from '../../../engine/render/look';
import type { ItemLook } from '../effects/ground-items';
import type { FallLook } from './falls';
import type { HeadTurnLook } from './head-turns';
import type { MoveClipLook } from './move-clips';
import type { MoveLean } from './move-leans';
import type { WreckBodyLook } from './wreck-bodies';

/** What the game's play draws on top of the engine's look: markers and things on the ground. */
export interface PlayLook {
  /** Rings where the hero was sent to walk, and under an enemy picked to attack. */
  walkMarker: number;
  targetMarker: number;
  /** Things lying on the ground, by their kind. */
  items: Record<string, ItemLook>;
  /** How a flying machine falls to the floor as it dies. */
  fall: FallLook;
  /** Where a fallen machine's body is found on its model. */
  wreckBody: WreckBodyLook;
  /** How much higher than its clip carries it a leaping machine flies at the top of its flight, in tiles (`extensions/leap.ts`). */
  leapArc: number;
  /**
   * How a leaping machine crouches before it leaves the floor, on top of its clip's own crouch: leaning forward to
   * `lean` radians over its first `seconds` of crouching, sprung back as it leaves the floor.
   */
  leapCrouch: { lean: number; seconds: number };
}

/** What the game's play draws of an actor on top of the engine's look of it. */
export interface PlayActorLook extends ActorLook {
  /** Body size relative to an ordinary actor, 1 if not given: taps reach further and labels sit higher on bigger ones. */
  scale?: number;
  /**
   * How the clips its moves play are played (`move-clips.ts`), by the clip names its moves give, where not each
   * stretched whole over its move.
   */
  moveClips?: Readonly<Record<string, MoveClipLook>>;
  /** How it leans forward into its moves, by the clip names its moves give, on top of their clips (`move-leans.ts`). */
  moveLeans?: Readonly<Record<string, MoveLean>>;
  /**
   * A heavy machine turning on the spot steps its feet round, its move clip played at this pace in tiles a second,
   * rather than spinning on them; it turns standing still if not given.
   */
  turnPace?: number;
  /** A head, such as a turret, that turns on its own to keep looking at U-7 (`head-turns.ts`). */
  headTurn?: HeadTurnLook;
  /** A light the actor carries, such as a lantern or a glowing eye, which fades as it dies. */
  light?: { colour: number; radius: number; intensity: number };
}

/** The game's look: the engine's, and what its play draws. */
export type GameLook = Omit<Look, 'actor'> & {
  play: PlayLook;
  actor(kind: string): PlayActorLook;
};
