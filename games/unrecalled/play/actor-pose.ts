import type { ActorPose } from '../../../engine/render/actor-figure';
import type { PlayActorLook } from './play-look';

/**
 * The clips an actor shows under its one-offs, by this game's names for them, for what it holds: dying wins over
 * moving, which wins over keeping up a continuous attack (`channelling`), which wins over idling, each only if its
 * model has that clip. Dying and moving cut a one-off short, since every one-off stops the legs. A flinch (a one-off
 * that yields) waits while it moves, rather than sliding along, and while it keeps up an attack, rather than breaking
 * it off; it leans into that attack as its look's `channelPose` says.
 */
export function actorPose(
  look: PlayActorLook,
  holding: string | null,
  moving: boolean,
  dead: boolean,
  speed: number,
  channelling: boolean,
): ActorPose {
  const { model, channelPose } = look;
  const held = holding === null ? undefined : model?.holding?.[holding]?.animations;
  const has = (name: string) => (held?.[name] ?? model?.animations[name]) !== undefined;
  if (dead && has('death')) return { base: 'death', holdLast: true, interrupt: true, speed };
  if (moving && !dead && has('move')) return { base: 'move', interrupt: true, busy: true, speed };
  if (channelling && !moving && !dead) {
    return { base: has('channel') ? 'channel' : 'idle', busy: true, speed, lean: channelPose?.lean ?? 0, shake: channelPose?.buzz ?? 0 };
  }
  return { base: 'idle', speed };
}
