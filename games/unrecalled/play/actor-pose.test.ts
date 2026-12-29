import { describe, expect, it } from 'vitest';
import { actorPose } from './actor-pose';
import type { ActorAnimator } from '../../../engine/render/look';
import type { PlayActorLook } from './play-look';

const ANIMATOR: ActorAnimator = { rest: 'idle', blend: 0.15, oneOffBlend: 0.08, leanRate: 10, paceRange: [0.4, 5], shakeRate: 60 };
const hero: PlayActorLook = {
  height: 1, radius: 0.3, model: { name: 'hero', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Run', death: 'Death' } },
};

describe('actorPose', () => {
  it('dies over moving, holding the last frame, moves over idling, keeping flinches off, each cutting a one-off short, and idles otherwise', () => {
    expect(actorPose(hero, true, true, 2)).toEqual({ base: 'death', holdLast: true, interrupt: true, speed: 2 });
    expect(actorPose(hero, true, false, 2)).toEqual({ base: 'move', interrupt: true, busy: true, speed: 2 });
    expect(actorPose(hero, false, false, 0)).toEqual({ base: 'idle', speed: 0 });
  });

  it('idles as it is, moving or dead, without the clip for it, as a hovering machine does', () => {
    const sentry: PlayActorLook = { height: 1, radius: 0.3, model: { name: 's', animator: ANIMATOR, animations: { idle: 'Idle' } } };
    expect(actorPose(sentry, true, false, 1)).toEqual({ base: 'idle', speed: 1 });
    expect(actorPose(sentry, false, true, 0)).toEqual({ base: 'idle', speed: 0 });
  });

  it('lies still on the last frame of its flinch once dead without a clip for dying, as the sentry does on the floor', () => {
    const sentry: PlayActorLook = {
      height: 1, radius: 0.3, model: { name: 's', animator: ANIMATOR, animations: { idle: 'Idle', hit: 'Hit' } },
    };
    expect(actorPose(sentry, false, true, 0)).toEqual({ base: 'hit', holdLast: true, interrupt: true, speed: 0 });
    expect(actorPose(sentry, false, false, 0)).toEqual({ base: 'idle', speed: 0 });
  });
});
