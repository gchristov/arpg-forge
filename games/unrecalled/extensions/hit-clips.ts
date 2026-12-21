import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS, type HitKind } from './combo';
import { SWING_SIGNALS, type Swing } from './combo-blows';

/**
 * U-7's clip for a hit of its combo: the model's clip, how far into it the blow lands as a share of it, for a clip of
 * several blows where each lands, and the clip that eases U-7 back out of the swing, if it has one.
 */
export interface HitClip {
  clip: string;
  impact: number;
  blows?: readonly number[];
  recovery?: string;
}

/** What the clips are played on: U-7's figure, through the renderer, or a test's stand-in. */
export interface ClipPlayer {
  /** Plays `clip` once, over `seconds` if given, else at its own pace. */
  play(clip: string, seconds?: number): void;
  /** Stretches the rest of the clip playing to last `seconds`. */
  retime(seconds: number): void;
}

/** How long a clip plays so that `impact` of the way through it comes `windUp` seconds in; with no wind-up, over `swing`. */
export const clipSeconds = (impact: number, windUp: number, swing: number): number => (windUp > 0 ? windUp / impact : swing);

/**
 * Plays U-7's clip for each hit as it swings, timed so the blow in the clip lands as the rules' blow does, then the rest
 * of it over what's left of the time between swings. A flurry's one long clip plays through at that pace, its blows
 * measured to match the rules'. Once a hit's clip is over, if no other swing has started and U-7 stands, its recovery
 * clip eases it back out.
 */
export class HitClips {
  private retimed = false;
  private recovery: string | null = null;
  private recoveryIn = 0;

  constructor(private readonly heroId: number, private readonly clips: Record<HitKind, HitClip>, private readonly player: ClipPlayer) {}

  /** The rules' signals, with the swing under way, if any. */
  react(events: readonly SimEvent[], swing: Swing | null): void {
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      const clip = this.clips[(e.kind ?? 'punch') as HitKind];
      if (!clip) continue;
      if (e.name === SWING_SIGNALS.swung && e.actorId === this.heroId) {
        this.player.play(clip.clip, clipSeconds(clip.impact, e.seconds ?? 0, swing?.hit.swingSeconds ?? 0));
        this.retimed = false;
        this.recovery = null;
      } else if (blowCame(e.name) && swing && !swing.hit.hitTimes) {
        // Once a swing, however many machines it lands on.
        if (this.retimed) continue;
        this.retimed = true;
        const rest = Math.max(swing.hit.swingSeconds - swing.hit.windUp, swing.hit.rooted);
        this.player.retime(rest);
        this.recovery = clip.recovery ?? null;
        this.recoveryIn = rest;
      }
    }
  }

  /** Each frame: the recovery clip once the hit's clip is over, if U-7 is `standing`. */
  advance(frameSeconds: number, standing: boolean): void {
    if (this.recovery === null) return;
    this.recoveryIn -= frameSeconds;
    if (this.recoveryIn > 0) return;
    if (standing) this.player.play(this.recovery);
    this.recovery = null;
  }
}

/** Whether a signal says a swing's blow came: landing on a machine, missing, or a slam coming down. */
const blowCame = (name: string): boolean =>
  name === SWING_SIGNALS.landed || name === SWING_SIGNALS.missed || name === COMBO_SIGNALS.slammed;
