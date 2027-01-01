import { describe, expect, it } from 'vitest';
import type { Move } from '../rules/moves/move';
import { MoveClips } from './move-clips';

const move = (name: string, clip: string | null, startedAt: number, length: number, seconds = 0): Move => ({
  type: name, name, clip, seconds, length, open: clip === null, startedAt,
});

function player() {
  const calls: string[] = [];
  const clips = new MoveClips({
    play: (id, clip, seconds) => void calls.push(`play ${id} ${clip} ${seconds.toFixed(3)}`),
    retime: (id, seconds) => void calls.push(`retime ${id} ${seconds.toFixed(3)}`),
  });
  return { clips, calls };
}

const LEAP = {
  leapCrouch: { clip: 'leap', to: 0.3 },
  leapFlight: { clip: 'leap', from: 0.3, to: 0.6 },
  leapLand: { clip: 'leap', from: 0.6 },
};

describe('move clips', () => {
  it('plays a move\'s clip once as it starts, stretched over its length, however many frames it runs', () => {
    const { clips, calls } = player();
    const slash = move('slash', 'slash', 1, 1.25);
    for (let frame = 0; frame < 30; frame++) {
      clips.follow(7, { ...slash, seconds: frame / 60 }, undefined);
      clips.endFrame();
    }
    expect(calls).toEqual(['play 7 slash 1.250']);
  });

  it('starts the same clip again for the next move that plays it, a new blow', () => {
    const { clips, calls } = player();
    clips.follow(7, move('strike', 'attack', 1, 0.3), undefined);
    clips.follow(7, move('strike', 'attack', 2, 0.3), undefined);
    expect(calls).toEqual(['play 7 attack 0.300', 'play 7 attack 0.300']);
  });

  it('plays nothing over a move that shows the base pose, leaving a clip that ran on past its move alone', () => {
    const { clips, calls } = player();
    clips.follow(7, move('strike', 'attack', 1, 0.28), { attack: { stretch: 1.8 } });
    clips.follow(7, move('wait', null, 1.28, 0.25), undefined);
    expect(calls).toEqual(['play 7 attack 0.504']);
    expect(clips.cut(7)).toBe(false);
  });

  it('carries one clip on through the moves that play its parts in turn, each part over its own move', () => {
    const { clips, calls } = player();
    clips.follow(7, move('crouch', 'leapCrouch', 1, 0.65), LEAP);
    clips.follow(7, move('flight', 'leapFlight', 1.65, 0.5), LEAP);
    clips.follow(7, move('recover', 'leapLand', 2.15, 0.8), LEAP);
    // The crouch's part over its 0.65 s; then the rest of the clip retimed so each later part lasts its move.
    expect(calls).toEqual(['play 7 leap 2.167', 'retime 7 1.167', 'retime 7 0.800']);
  });

  it('stretches a move joined partway over what is left of it', () => {
    const { clips, calls } = player();
    clips.follow(7, move('slash', 'slash', 1, 1.25, 0.25), undefined);
    expect(calls).toEqual(['play 7 slash 1.000']);
  });

  it('cuts a clip short once, when its move was broken off for one that plays none', () => {
    const { clips } = player();
    clips.follow(7, move('slash', 'slash', 1, 1.25), undefined);
    clips.follow(7, move('stunned', null, 1.5, 2), undefined);
    expect([clips.cut(7), clips.cut(7)]).toEqual([true, false]);
  });

  it('forgets an actor it no longer follows', () => {
    const { clips, calls } = player();
    const slash = move('slash', 'slash', 1, 1.25);
    clips.follow(7, slash, undefined);
    clips.endFrame();
    clips.endFrame();
    clips.follow(7, slash, undefined);
    expect(calls).toHaveLength(2);
  });
});
