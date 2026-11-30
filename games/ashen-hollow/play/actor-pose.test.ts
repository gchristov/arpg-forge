import { describe, expect, it } from 'vitest';
import type { ActorLook } from '../../../engine/render/look';
import { actorPose } from './actor-pose';

const look = (animations: Record<string, string>): ActorLook => ({
  height: 1, radius: 0.3,
  model: { name: 'm', animator: { rest: 'idle', blend: 0.15, oneOffBlend: 0.08, leanRate: 10, paceRange: [0.4, 5], shakeRate: 60 }, animations },
});
const fighter = look({ idle: 'Idle', move: 'Run', death: 'Death' });

describe('actorPose', () => {
  it('dies over moving, holding the last frame and cutting a one-off short', () => {
    expect(actorPose(fighter, true, true, 2)).toEqual({ base: 'death', holdLast: true, interrupt: true, speed: 2 });
  });

  it('moves, cutting a one-off short and keeping flinches off while it does', () => {
    expect(actorPose(fighter, true, false, 2)).toEqual({ base: 'move', interrupt: true, busy: true, speed: 2 });
  });

  it('idles otherwise, letting one-offs play out', () => {
    expect(actorPose(fighter, false, false, 0)).toEqual({ base: 'idle', speed: 0 });
  });

  it('idles as it is, moving or dead, without the clip for it', () => {
    const standing = look({ idle: 'Idle' });
    expect(actorPose(standing, true, false, 1)).toEqual({ base: 'idle', speed: 1 });
    expect(actorPose(standing, false, true, 0)).toEqual({ base: 'idle', speed: 0 });
  });
});
