import { describe, expect, it } from 'vitest';
import { actorPose } from './actor-pose';
import type { ActorAnimator } from '../../../engine/render/look';
import type { PlayActorLook } from './play-look';

const ANIMATOR: ActorAnimator = { rest: 'idle', blend: 0.15, oneOffBlend: 0.08, leanRate: 10, paceRange: [0.4, 5] };
const hero: PlayActorLook = {
  colour: 0, height: 1, radius: 0.3, channelPose: { lean: 0.18, buzz: 0.012 },
  model: {
    name: 'hero', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Run', death: 'Death' },
    holding: { saw: { animations: { idle: 'IdleLoop', channel: 'Cut' } } },
  },
};

describe('actorPose', () => {
  it('dies over moving and channelling, holding the last frame and cutting a one-off short', () => {
    expect(actorPose(hero, 'saw', true, true, 2, true)).toEqual({ base: 'death', holdLast: true, interrupt: true, speed: 2 });
  });

  it('moves over channelling, cutting a one-off short and keeping flinches off while it does', () => {
    expect(actorPose(hero, 'saw', true, false, 2, true)).toEqual({ base: 'move', interrupt: true, busy: true, speed: 2 });
  });

  it('channels with what it holds, leaning in as its look says and keeping flinches off', () => {
    expect(actorPose(hero, 'saw', false, false, 0, true)).toEqual({ base: 'channel', busy: true, speed: 0, lean: 0.18, shake: 0.012 });
  });

  it('idles while channelling with nothing that has a channel clip, still keeping flinches off', () => {
    expect(actorPose(hero, null, false, false, 0, true)).toEqual({ base: 'idle', busy: true, speed: 0, lean: 0.18, shake: 0.012 });
  });

  it('idles as it is, moving or dead, without the clip for it, as a hovering machine does', () => {
    const sentry: PlayActorLook = { colour: 0, height: 1, radius: 0.3, model: { name: 's', animator: ANIMATOR, animations: { idle: 'Idle' } } };
    expect(actorPose(sentry, null, true, false, 1, false)).toEqual({ base: 'idle', speed: 1 });
    expect(actorPose(sentry, null, false, true, 0, false)).toEqual({ base: 'idle', speed: 0 });
  });
});
