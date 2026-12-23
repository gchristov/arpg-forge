import { describe, expect, it } from 'vitest';
import { LINK_CLIPS } from '../art/look';
import { DriveClip, driveClipShare, type DriveClips } from './link-drive';

const CLIPS: DriveClips = { drive: 'Punch', seconds: 1, drawnBack: 0.2, struck: 0.3, hold: 'Hold', holdSeconds: 0.5 };

/** A clip player that plays the clip as a figure would, each frame at the pace it was last given. */
function playedClip() {
  const clip = { name: '', at: 0, pace: 0, seconds: 0 };
  return {
    clip,
    player: {
      play(name: string, seconds?: number) {
        clip.name = name;
        clip.at = 0;
        clip.seconds = seconds ?? 1;
        clip.pace = 1 / clip.seconds;
      },
      retime(seconds: number) {
        clip.pace = (1 - clip.at) / seconds;
      },
    },
    frame(seconds: number) {
      clip.at = Math.min(1, clip.at + clip.pace * seconds);
    },
  };
}

describe('the clip of Link\'s drive', () => {
  it('goes through the draw-back as U-7 draws back, then on to the strike, slow at first, as the hand goes in', () => {
    expect(driveClipShare(CLIPS, 0, 0, 2.5)).toBe(0);
    expect(driveClipShare(CLIPS, 1, 0, 2.5)).toBeCloseTo(0.2, 9);
    expect(driveClipShare(CLIPS, 1, 0.5, 2.5)).toBeLessThan(0.225);
    expect(driveClipShare(CLIPS, 1, 1, 2.5)).toBeCloseTo(0.3, 9);
  });

  it('keeps pace with the drive frame by frame, faster towards the end, then holds the arm out', () => {
    const { clip, player, frame } = playedClip();
    const drive = new DriveClip(CLIPS, player);
    const frameSeconds = 1 / 60;
    const [drawBack, reach] = [0.15, 0.25];
    drive.start(drawBack);
    const paces: number[] = [];
    const timing = { windUpSeconds: drawBack, lungeSeconds: reach, drive: 2.5 };
    // As in a frame of the game: the look reads the rules, then the figure is drawn on by a frame.
    const frames = Math.round((drawBack + reach) / frameSeconds);
    for (let k = 0; k < frames; k++) {
      const t = k * frameSeconds;
      drive.advance(frameSeconds, Math.min(1, t / drawBack), Math.max(0, Math.min(1, (t - drawBack) / reach)), timing);
      if (t >= drawBack) paces.push(clip.pace);
      frame(frameSeconds);
    }
    expect(clip.at).toBeCloseTo(CLIPS.struck, 3);
    expect(paces.at(-1)!).toBeGreaterThan(4 * paces[0]!);
    drive.strike();
    expect([clip.name, clip.seconds]).toEqual(['Hold', 0.5]);
  });

  it('lets go of the clip at once when the Link ends before the hand goes in, and stays let go', () => {
    const { clip, player, frame } = playedClip();
    const drive = new DriveClip(CLIPS, player);
    const timing = { windUpSeconds: 0.15, lungeSeconds: 0.25, drive: 2.5 };
    drive.start(0.15);
    drive.advance(1 / 60, 1, 0, timing);
    frame(1 / 60);
    drive.stop();
    frame(0.1);
    expect(clip.at).toBeCloseTo(1, 9);
    const after = { ...clip };
    // Each frame with no Link under way stops it again, which leaves whatever U-7 plays next alone.
    drive.stop();
    drive.advance(1 / 60, 1, 0.5, timing);
    drive.strike();
    expect(clip).toEqual(after);
  });

  it('plays U-7\'s Punch clip, drawing back before it strikes', () => {
    expect(LINK_CLIPS.drawnBack).toBeGreaterThan(0);
    expect(LINK_CLIPS.drawnBack).toBeLessThan(LINK_CLIPS.struck);
    expect(LINK_CLIPS.struck).toBeLessThan(1);
  });
});
