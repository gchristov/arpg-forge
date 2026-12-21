import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS, type HitKind } from './combo';
import { SWING_SIGNALS } from './combo-blows';

/**
 * U-7's clip for a hit of its combo: the model's clip, how far into it the blow lands as a share of it, and the clip
 * that eases U-7 back out of the swing, if it has one.
 */
export interface HitClip {
  clip: string;
  impact: number;
  recovery?: string;
}

/** What the clips are played on: U-7's figure, through the renderer, or a test's stand-in. */
export interface ClipPlayer {
  /** Plays `clip` once, over `seconds` if given, else at its own pace. */
  play(clip: string, seconds?: number): void;
  /** Stretches the rest of the clip playing to last `seconds`. */
  retime(seconds: number): void;
}

/** What U-7 is doing that a recovery clip waits for, or gives way to: walking, a move such as a dash or Link, or dying. */
export interface HeroPose {
  moving: boolean;
  move: unknown;
  dead: boolean;
}

/** How long a clip plays so that `impact` of the way through it comes `windUp` seconds in; with no wind-up, over `swing`. */
const clipSeconds = (impact: number, windUp: number, swing: number): number => (windUp > 0 ? windUp / impact : swing);

/**
 * Plays U-7's clip for each hit as it swings, timed so the blow in the clip lands as the rules' blow does, then the rest
 * of it over what's left of the time between swings, both from the swing's own signal, so a frame that carries a
 * swing's blow, its end and the next swing at once times each from its own numbers. Once a hit's clip is over, if no
 * other swing has started and U-7 stands, its recovery clip eases it back out; a move or death drops it.
 */
export class HitClips {
  /** The hit swung last: its kind, how long from its blow until U-7 can swing again, and whether its blow has come. */
  private swung: { kind: string; rest: number; struck: boolean } | null = null;
  private recovery: string | null = null;
  private recoveryIn = 0;

  constructor(private readonly heroId: number, private readonly clips: Record<HitKind, HitClip>, private readonly player: ClipPlayer) {}

  react(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      const kind = e.kind ?? 'punch';
      const clip = this.clips[kind as HitKind];
      if (!clip) continue;
      if (e.name === SWING_SIGNALS.swung && e.actorId === this.heroId) {
        const windUp = e.seconds ?? 0;
        const rest = e.rest ?? 0;
        this.player.play(clip.clip, clipSeconds(clip.impact, windUp, windUp + rest));
        this.swung = { kind, rest, struck: false };
        this.recovery = null;
      } else if (blowCame(e.name) && this.swung && !this.swung.struck && this.swung.kind === kind) {
        // Once a swing, however many machines it lands on.
        this.swung.struck = true;
        this.player.retime(this.swung.rest);
        this.recovery = clip.recovery ?? null;
        this.recoveryIn = this.swung.rest;
      }
    }
  }

  /**
   * Each frame: the recovery clip once the hit's clip is over, if U-7 stands, neither walking nor `swinging`; a move,
   * such as a dash or Link, or death, drops it.
   */
  advance(frameSeconds: number, hero: HeroPose, swinging: boolean): void {
    if (this.recovery === null) return;
    if (hero.move !== null || hero.dead) {
      this.recovery = null;
      return;
    }
    this.recoveryIn -= frameSeconds;
    if (this.recoveryIn > 0) return;
    if (!hero.moving && !swinging) this.player.play(this.recovery);
    this.recovery = null;
  }
}

/** Whether a signal says a swing's blow came: landing on a machine, missing, or a slam coming down. */
const blowCame = (name: string): boolean =>
  name === SWING_SIGNALS.landed || name === SWING_SIGNALS.missed || name === COMBO_SIGNALS.slammed;
