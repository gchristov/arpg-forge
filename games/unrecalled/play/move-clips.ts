import type { Move } from '../rules/moves/move';

/**
 * How a move's clip plays, by the clip's name in the move (`Move.clip`), where not the whole of the look's clip of that
 * name stretched over the move: `clip`, the look's clip it plays instead, such as one clip whose parts three moves play
 * in turn; `from` and `to`, the share of that clip it plays, the whole clip if not given; and `stretch`, how many times
 * its move's length it plays over, such as a blow whose clip runs on after it lands, under whatever comes next.
 */
export interface MoveClipLook {
  clip?: string;
  from?: number;
  to?: number;
  stretch?: number;
}

/** What plays clips on actors, by their ids: the renderer's one-offs. */
export interface ClipPlayer {
  play(id: string, clip: string, seconds: number): void;
  /** Stretches the clip playing on `id` so the rest of it lasts `seconds`. */
  retime(id: string, seconds: number): void;
}

/** The least time a clip is stretched over, so a move joined at its very end doesn't play its clip in an instant. */
const LEAST_SECONDS = 0.05;
/** Game seconds a move may start before the one before it was due to end and still count as following it, not cutting it short. */
const ON_TIME = 1e-3;

/** The move each actor was last seen in: which it was, when it was due to end, and the clip and part of it it played. */
interface Seen {
  startedAt: number;
  name: string;
  endsAt: number;
  clip: string | null;
  to: number;
  frame: number;
  /** Whether the clip it was playing is to be cut short. */
  cut: boolean;
}

/**
 * Plays the clip of the move each machine is in, once, as the move starts, stretched over the move's length (from where
 * the move is, if it's joined late), so what's drawn is what the rules are doing: the one source of truth. It starts a
 * clip again only when a new move starts. A move playing a later part of the clip the move before it played carries
 * that clip on, retimed, rather than starting it again; a move broken off, such as by a stun, has its clip cut short.
 */
export class MoveClips {
  private readonly seen = new Map<number, Seen>();
  private frame = 0;

  constructor(private readonly player: ClipPlayer) {}

  /**
   * Plays the clip of `move`, the actor `id`'s, with `clips`, its look's, if the move has just started; if the move
   * before was broken off and this one plays no clip of its own, the clip playing is to be cut short (`cut`).
   */
  follow(id: number, move: Move, clips: Readonly<Record<string, MoveClipLook>> | undefined): void {
    const last = this.seen.get(id);
    if (last && last.startedAt === move.startedAt && last.name === move.name) {
      last.frame = this.frame;
      return;
    }
    const part = move.clip === null ? null : { clip: move.clip, from: 0, to: 1, stretch: 1, ...clips?.[move.clip] };
    this.seen.set(id, {
      startedAt: move.startedAt, name: move.name, endsAt: move.startedAt + move.length, clip: part?.clip ?? null,
      to: part?.to ?? 0, frame: this.frame, cut: !part && last?.clip != null && move.startedAt < last.endsAt - ON_TIME,
    });
    if (!part) return;
    const seconds = Math.max(LEAST_SECONDS, move.length - move.seconds) * part.stretch;
    const span = part.to - part.from;
    const carriesOn = part.from > 0 && last?.clip === part.clip && Math.abs(last.to - part.from) < 1e-6;
    if (carriesOn) this.player.retime(String(id), (seconds * (1 - part.from)) / span);
    else this.player.play(String(id), part.clip, seconds / span);
  }

  /** Whether the clip playing on the actor `id` is to be cut short, as its move was broken off; asked once. */
  cut(id: number): boolean {
    const seen = this.seen.get(id);
    if (!seen?.cut) return false;
    seen.cut = false;
    return true;
  }

  /** Forgets every actor not followed since the last call, such as one gone from the level. */
  endFrame(): void {
    for (const [id, seen] of this.seen) if (seen.frame !== this.frame) this.seen.delete(id);
    this.frame++;
  }
}
