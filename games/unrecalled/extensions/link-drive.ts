import type { ClipPlayer } from './hit-clips';
import { easeIn, type LinkSettings } from './link';

/** What the drive's clip is timed by: Link's rules' draw-back and drive, and how sharply the drive speeds up. */
export type DriveTiming = Pick<LinkSettings, 'windUpSeconds' | 'lungeSeconds' | 'drive'>;

/**
 * The clips U-7 plays for Link: `drive`, `seconds` long, drawing the fist back by `drawnBack` of the way through it and
 * striking, the hand out furthest, at `struck`; then, as the hand goes in, `hold` over `holdSeconds`, keeping the arm
 * out while the core drains.
 */
export interface DriveClips {
  drive: string;
  seconds: number;
  drawnBack: number;
  struck: number;
  hold: string;
  holdSeconds: number;
}

/** The drive's clip never quite stops, so it can be stretched again from where it is: at least this share a second. */
const SLOWEST = 0.01;
/** A drive cut short runs the rest of its clip over this long, so U-7's own clips take over from it. */
const LET_GO_SECONDS = 0.1;

/**
 * How far through the drive's clip U-7 is, as a share of it: through the draw-back at the clip's own pace as U-7 draws
 * back (`drawnBack`, 0 to 1), then on to the strike as it drives in (`driven`, 0 to 1), slow at first and faster and
 * faster, as the rules' drive moves it (`easeIn` to the power `drive`).
 */
export function driveClipShare(clips: DriveClips, drawnBack: number, driven: number, drive: number): number {
  return clips.drawnBack * drawnBack + (clips.struck - clips.drawnBack) * easeIn(driven, drive);
}

/**
 * Plays the drive's clip as U-7 draws back and drives in, stretching it afresh each frame so it keeps pace with the
 * rules' drive (`linkDrive` in `link.ts`), speeding up as the drive does, the fist out furthest as the hand goes in.
 */
export class DriveClip {
  /** How far through the clip it was told to be last frame, as a share of it; null while no drive is under way. */
  private told: number | null = null;

  constructor(private readonly clips: DriveClips, private readonly player: ClipPlayer) {}

  /** The drive starts: the clip plays from its start at its draw-back's pace over `drawBackSeconds`. */
  start(drawBackSeconds: number): void {
    const { clips } = this;
    this.told = 0;
    const pace = drawBackSeconds > 0 ? clips.drawnBack / drawBackSeconds : 1;
    this.player.play(clips.drive, 1 / Math.max(SLOWEST, pace));
  }

  /**
   * Each frame of the drive, `drawnBack` and `driven` of the way through its parts now: on to where the drive will be
   * `frameSeconds` from now, as the clip is drawn next.
   */
  advance(frameSeconds: number, drawnBack: number, driven: number, timing: DriveTiming): void {
    if (this.told === null || frameSeconds <= 0) return;
    const { windUpSeconds, lungeSeconds, drive } = timing;
    const elapsed = drawnBack * windUpSeconds + driven * lungeSeconds + frameSeconds;
    const nextDrawnBack = windUpSeconds > 0 ? Math.min(1, elapsed / windUpSeconds) : 1;
    const nextDriven = lungeSeconds > 0 ? Math.min(1, Math.max(0, (elapsed - windUpSeconds) / lungeSeconds)) : 1;
    const want = driveClipShare(this.clips, nextDrawnBack, nextDriven, drive);
    const pace = Math.max(SLOWEST, (want - this.told) / frameSeconds);
    // The rest of the clip from where it is now, at that pace.
    this.player.retime((1 - this.told) / pace);
    this.told = Math.min(1, this.told + pace * frameSeconds);
  }

  /** The hand goes in: the arm is held out while the core drains. */
  strike(): void {
    if (this.told === null) return;
    this.told = null;
    this.player.play(this.clips.hold, this.clips.holdSeconds);
  }

  /**
   * The Link ends before the hand goes in, such as when the machine dies of something else: the clip, slowed to keep
   * pace with the drive, runs out at once, rather than leaving U-7 held in its pose.
   */
  stop(): void {
    if (this.told === null) return;
    this.told = null;
    this.player.retime(LET_GO_SECONDS);
  }
}
