/** How a machine's head, such as a turret, turns on its own to keep looking at U-7, for the look only. */
export interface HeadTurnLook {
  /** The bone it turns, about its own length (`ActorPose.turns`), standing upright in its body. */
  bone: string;
  /** How fast it comes round, in radians a second. */
  speed: number;
}

/** `radians` wrapped into -π to π. */
const wrap = (radians: number): number => Math.atan2(Math.sin(radians), Math.cos(radians));

/**
 * How far round from the way a body faces (`facingX`, `facingY`) its head must turn to look along (`toX`, `toY`), in
 * radians from -π to π, above 0 towards its left, (`facingY`, `-facingX`), the way a turn about its upright bone goes.
 */
export function headAngle(facingX: number, facingY: number, toX: number, toY: number): number {
  return Math.atan2(toX * facingY - toY * facingX, toX * facingX + toY * facingY);
}

/**
 * Each head turned so far, by actor, coming round towards where it wants to look no faster than its look's speed,
 * the shorter way round, so it swings over behind the body once U-7 circles it. The rules never see it.
 */
export class HeadTurns {
  private readonly turns = new Map<number, Record<string, number>>();

  /**
   * The turns for actor `id`'s pose this frame: its head (`look.bone`) `frameSeconds` further round towards `wanted`
   * radians, or held where it is with no `wanted`. The same record each frame.
   */
  turn(id: number, look: HeadTurnLook, wanted: number | null, frameSeconds: number): Readonly<Record<string, number>> {
    let turns = this.turns.get(id);
    if (!turns) this.turns.set(id, (turns = { [look.bone]: 0 }));
    const now = turns[look.bone] ?? 0;
    if (wanted === null) return turns;
    const most = look.speed * frameSeconds;
    const left = wrap(wanted - now);
    turns[look.bone] = wrap(now + Math.max(-most, Math.min(most, left)));
    return turns;
  }

  /** Forgets actors other than those `keep` says to, such as machines gone from the level. */
  keepOnly(keep: (id: number) => boolean): void {
    for (const id of this.turns.keys()) if (!keep(id)) this.turns.delete(id);
  }
}
