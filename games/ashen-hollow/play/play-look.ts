import type { Look } from '../../../engine/render/look';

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

/** The game's look: the engine's, and what its play draws. */
export type GameLook = Look & { play: PlayLook };
