import type { EnemyPhase, EnemyType } from '../content';
import type { Enemy, GameState } from '../state';

/** What an enemy keeps in its memory: the phase it's in, 0 for its kind as given, 1 for its first phase and so on. */
const PHASE = 'phase';

export const phaseOf = (e: Enemy): number => e.memory[PHASE] ?? 0;

/** An enemy's kind as it fights now: its kind's numbers and brain, with those of the phase it's in over them. */
export function kindNow(state: GameState, e: Enemy): EnemyType {
  const type = state.rules.enemies[e.kind]!;
  const phase = phaseOf(e);
  return phase === 0 || !type.phases ? type : { ...type, ...type.phases[phase - 1]!.kind };
}

/**
 * Moves an enemy on into the last phase its health has fallen into, if that's a later one than it's in, phases only
 * ever going forward; the phase it entered, or null if it stays in its own.
 */
export function enterDuePhase(state: GameState, e: Enemy): EnemyPhase | null {
  const phases = state.rules.enemies[e.kind]?.phases;
  if (!phases) return null;
  const now = phaseOf(e);
  let due = now;
  while (due < phases.length && e.hp < e.maxHp * phases[due]!.below) due++;
  if (due === now) return null;
  e.memory[PHASE] = due;
  return phases[due - 1]!;
}
