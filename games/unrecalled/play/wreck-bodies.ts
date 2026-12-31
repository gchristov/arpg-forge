import type { Vec2 } from '../../../engine/core/math';
import type { Enemy } from '../rules/state';

/**
 * Where a fallen machine's body is found on its model, for the look only: the bone (`bone`) its kind's body hangs from,
 * by kind, and the seconds after it falls (`settleSeconds`) by which every death clip and crash to the floor is over.
 */
export interface WreckBodyLook {
  bone: Readonly<Record<string, string>>;
  settleSeconds: number;
}

/** Where an actor's bone is as last drawn, false if it isn't shown or has no such bone; and the id it's drawn under. */
export interface BodyFinder {
  bone(id: string, bone: string, out: { x: number; y: number; h: number }): boolean;
  drawnId(e: Enemy): string;
}

/**
 * Where each fallen machine's body lies as drawn, so what comes off a wreck (its sparks, the ring under it, Link's
 * current) comes from the body rather than from where the rules stand it: a death clip can carry a body a tile or more
 * away. Read from its body bone while it falls, then kept once it has settled, so a wreck lying still costs nothing; a
 * machine whose bone can't be found is taken where the rules stand it. The rules' positions are left alone.
 */
export class WreckBodies {
  private readonly settled = new Map<number, Vec2>();
  private readonly at = { x: 0, y: 0, h: 0 };

  constructor(private readonly finder: BodyFinder, private readonly look: WreckBodyLook) {}

  /** Where the body of the machine `e` is on the floor, standing or fallen. Writes into `out`. */
  of(e: Enemy, out: Vec2): Vec2 {
    const kept = this.settled.get(e.id);
    if (e.dead && kept) {
      out.x = kept.x;
      out.y = kept.y;
      return out;
    }
    const bone = this.look.bone[e.kind];
    const found = e.dead && bone !== undefined && this.finder.bone(this.finder.drawnId(e), bone, this.at);
    out.x = found ? this.at.x : e.x;
    out.y = found ? this.at.y : e.y;
    if (found && e.deadFor >= this.look.settleSeconds) this.settled.set(e.id, { x: out.x, y: out.y });
    return out;
  }

  /** Forgets every body but those of `fallen`, once a frame, so ids of machines gone don't pile up. */
  keepOnly(fallen: readonly Enemy[]): void {
    if (this.settled.size === 0) return;
    for (const id of this.settled.keys()) if (!fallen.some((e) => e.id === id && e.dead)) this.settled.delete(id);
  }
}
