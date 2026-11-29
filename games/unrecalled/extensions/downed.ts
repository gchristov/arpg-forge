import { dist } from '../../../engine/core/math';
import { findEnemy } from '../../../engine/sim/combat';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../../../engine/sim/state';
import { attacksItsOwnWay } from '../../../engine/sim/weapon-attacks';

/** How far round U-7 it looks for the next machine that's down (stunned, as by the EMP). */
const NEXT_DOWNED_RANGE = 6;

/** Moves U-7 straight on to the nearest machine that's still down, if there is one; both its weapons finish them off. */
export function goForNextDowned(state: GameState): void {
  const { hero } = state;
  let best: Enemy | null = null;
  let bestDistance = NEXT_DOWNED_RANGE;
  for (const e of currentLevel(state).enemies) {
    if (e.dead || e.stunnedFor <= 0) continue;
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (d < bestDistance) [best, bestDistance] = [e, d];
  }
  if (!best) return;
  hero.targetId = best.id;
  hero.path = null;
  hero.repathTimer = 0;
}

/**
 * After a skill such as the EMP, with either of U-7's weapons in hand, U-7 goes for the nearest machine that's down,
 * unless it's on one already. `events` are what the command just given did.
 */
export function goForDownedAfterSkill(state: GameState, events: SimEvent[]): void {
  if (!events.some((e) => e.type === 'SkillUsed') || !attacksItsOwnWay(state)) return;
  if ((findEnemy(state, state.hero.targetId)?.stunnedFor ?? 0) <= 0) goForNextDowned(state);
}
