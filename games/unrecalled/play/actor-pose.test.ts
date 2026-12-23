import { describe, expect, it } from 'vitest';
import { actorPose } from './actor-pose';
import type { ActorAnimator } from '../../../engine/render/look';
import type { PlayActorLook } from './play-look';

const ANIMATOR: ActorAnimator = { rest: 'idle', blend: 0.15, oneOffBlend: 0.08, leanRate: 10, paceRange: [0.4, 5], shakeRate: 60 };
const hero: PlayActorLook = {
  height: 1, radius: 0.3, model: { name: 'hero', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Run', death: 'Death' } },
};

describe('actorPose', () => {
  it('dies over moving, holding the last frame and cutting a one-off short', () => {
    expect(actorPose(hero, true, true, 2)).toEqual({ base: 'death', holdLast: true, interrupt: true, speed: 2 });
  });

  it('moves over idling, cutting a one-off short and keeping flinches off while it does', () => {
    expect(actorPose(hero, true, false, 2)).toEqual({ base: 'move', interrupt: true, busy: true, speed: 2 });
  });

  it('idles otherwise', () => {
    expect(actorPose(hero, false, false, 0)).toEqual({ base: 'idle', speed: 0 });
  });

  it('idles as it is, moving or dead, without the clip for it, as a hovering machine does', () => {
    const sentry: PlayActorLook = { height: 1, radius: 0.3, model: { name: 's', animator: ANIMATOR, animations: { idle: 'Idle' } } };
    expect(actorPose(sentry, true, false, 1)).toEqual({ base: 'idle', speed: 1 });
    expect(actorPose(sentry, false, true, 0)).toEqual({ base: 'idle', speed: 0 });
  });
});
