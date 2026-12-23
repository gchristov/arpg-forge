import type { ActorLook, Look } from '../../../engine/render/look';
import type { ItemLook } from '../effects/ground-items';

/** What the game's play draws on top of the engine's look: markers and things on the ground. */
export interface PlayLook {
  /** Rings where the hero was sent to walk, and under an enemy picked to attack. */
  walkMarker: number;
  targetMarker: number;
  /** Things lying on the ground, by their kind. */
  items: Record<string, ItemLook>;
}

/** What the game's play draws of an actor on top of the engine's look of it. */
export interface PlayActorLook extends ActorLook {
  /** Body size relative to an ordinary actor, 1 if not given: taps reach further and labels sit higher on bigger ones. */
  scale?: number;
  /** A light the actor carries, such as a lantern or a glowing eye, which fades as it dies. */
  light?: { colour: number; radius: number; intensity: number };
  /** What gushes and puddles under it when it's killed: oil from a machine, blood from a beast. */
  spatter?: { colour: number };
  /** The mark it leaves on the ground when it dies, such as blood or bone dust. */
  remains?: { radius: number; colour: number; opacity: number };
}

/** The game's look: the engine's, and what its play draws. */
export type GameLook = Omit<Look, 'actor'> & {
  play: PlayLook;
  actor(kind: string): PlayActorLook;
};
