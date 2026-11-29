import type { Command, Enemy, GameState } from '../../../engine/sim/state';
import { linkCommand, linkTarget } from './link';
import { salvageCommand, salvageTarget } from './salvage';

/** What Link would do now: finish a broken machine, or salvage a wreck, and on which. */
export interface LinkAction {
  does: 'finish' | 'salvage';
  target: Enemy;
}

/** What Link would do now, if anything: finishing a broken machine comes before salvaging a wreck. */
export function linkAction(state: GameState): LinkAction | null {
  const broken = linkTarget(state);
  if (broken) return { does: 'finish', target: broken };
  const wreck = salvageTarget(state);
  return wreck ? { does: 'salvage', target: wreck } : null;
}

/** The command that does `action`. */
export const linkActionCommand = (action: LinkAction): Command =>
  action.does === 'finish' ? linkCommand(action.target.id) : salvageCommand(action.target.id);
