import type { ActorLook, Look, PropLook, StructureLook } from '../../../engine/render/look';
import type { GoalArrowLook } from '../effects/goal-arrow';
import type { ItemLook } from '../effects/ground-items';

/** A burst: the flash it makes, and the scorch it leaves on the ground, if any. */
export interface BurstLook {
  flash: number;
  scorch?: number;
}

/** What the game's play draws on top of the engine's look: markers, lights on fighters and shots, bursts, things on the ground and guidance. */
export interface PlayLook {
  /** Rings where the hero was sent to walk, and under an enemy picked to attack. */
  walkMarker: number;
  targetMarker: number;
  /** Light cast by a flying skill projectile and around a boss. */
  skillLight: number;
  bossLight: number;
  /**
   * Lightning of this colour for the hero's skills: bursts arc to every enemy they hit and fork outwards, and skill
   * projectiles crackle as they fly, and bursts swell into a dome of energy in place of their flash. Without it, skills
   * show only their flash.
   */
  lightning?: number;
  /** Things lying on the ground, by their kind. */
  items: Record<string, ItemLook>;
  /**
   * Guidance to the quest's next goal: the `arrow` on the ground by the hero pointing the way, with a "!" of the same
   * colour over the townsperson to talk to, and townspeople's names in `name` when the hero is near. Without it, the
   * game gives no guidance in the world.
   */
  guide?: { name: number; arrow: GoalArrowLook };
  explosion: BurstLook;
  /** What a weapon lying on the ground is called, shown over it; its id if not given. */
  weaponName?(weapon: string): string;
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

/** What the game's play draws of a prop on top of the engine's look of it. */
export type PlayPropLook = PropLook & {
  /** How tall it stands, in tiles, for the mark shown over it. */
  height?: number;
  /** Flames burning on top, such as a fire in a barrel: `height` tiles up, about `size` tiles tall. */
  flame?: { height: number; size: number; colour: number };
};

/** What the game's play draws of a building on top of the engine's look of it. */
export type PlayStructureLook = StructureLook & {
  /**
   * A lit sign over the door of a building put together from a kit, `width` by `height` tiles, its middle `above` tiles
   * over the top of the door.
   */
  sign?: { colour: number; width: number; height: number; above: number };
};

/** The game's look: the engine's, and what its play draws. */
export type GameLook = Omit<Look, 'actor' | 'prop' | 'structure'> & {
  play: PlayLook;
  actor(kind: string): PlayActorLook;
  prop(kind: number, levelId: string): PlayPropLook | null;
  structure(kind: string): PlayStructureLook;
};
