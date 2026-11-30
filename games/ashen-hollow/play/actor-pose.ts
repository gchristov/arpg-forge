import type { ActorPose } from '../../../engine/render/actor-figure';
import type { ActorLook } from '../../../engine/render/look';

/**
 * The clips an actor shows under its one-offs, by this game's names for them: dying wins over moving, which wins over
 * idling, each only if its model has that clip. Dying and moving cut a one-off short, since every one-off stops the
 * legs, and a flinch (a one-off that yields) waits while it moves rather than sliding along.
 */
export function actorPose(look: ActorLook, moving: boolean, dead: boolean, speed: number): ActorPose {
  const has = (name: string) => look.model?.animations[name] !== undefined;
  if (dead && has('death')) return { base: 'death', holdLast: true, interrupt: true, speed };
  if (moving && !dead && has('move')) return { base: 'move', interrupt: true, busy: true, speed };
  return { base: 'idle', speed };
}
