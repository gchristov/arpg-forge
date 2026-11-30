import type { ActorLook, Look } from '../../../engine/render/look';

/** A burst: the flash it makes, and the scorch it leaves on the ground, if any. */
export interface BurstLook {
  flash: number;
  scorch?: number;
}

/** What the game's play draws on top of the engine's look: markers, lights on fighters and shots, bursts and guidance. */
export interface PlayLook {
  /** Rings where the hero was sent to walk, and under an enemy picked to attack. */
  walkMarker: number;
  targetMarker: number;
  /** Light cast by a flying skill projectile, by a warning circle and around a boss. */
  skillLight: number;
  telegraphLight: number;
  bossLight: number;
  /**
   * Guidance to the quest's next goal: the look's `arrow` on the ground by the hero pointing the way, with a "!" of the
   * same colour over the townsperson to talk to, and townspeople's names in `name` when the hero is near. Without it,
   * the game gives no guidance in the world.
   */
  guide?: { name: number };
  /** Chimney smoke. */
  smoke: number;
  explosion: BurstLook;
  slam: BurstLook;
}

/** What the game's play draws of an actor on top of the engine's look of it. */
export interface PlayActorLook extends ActorLook {
  /** Body size relative to an ordinary actor, 1 if not given: taps reach further and labels sit higher on bigger ones. */
  scale?: number;
  /** A light the actor carries, such as a lantern or a glowing eye, which fades as it dies. */
  light?: { colour: number; radius: number; intensity: number };
  /**
   * What spurts out of it while it's cut into, and gushes and puddles under it when it's killed: oil from a machine,
   * blood from a beast.
   */
  spatter?: { colour: number };
  /** The mark it leaves on the ground when it dies, such as blood or bone dust. */
  remains?: { radius: number; colour: number; opacity: number };
  /**
   * How it keeps up a continuous attack, such as cutting with a chainsaw, besides its `channel` animation: how far, in
   * radians, it leans in, and how far, in tiles, what it holds shakes each way. Neither if not given.
   */
  channelPose?: { lean: number; buzz: number };
}

/** The game's look: the engine's, and what its play draws. */
export type GameLook = Omit<Look, 'actor'> & { play: PlayLook; actor(kind: string): PlayActorLook };
