import type { QuestStep } from './content';
import type { GameState, SimEvent } from './state';

/** Something a game's rules do on reaching a quest step that names it in its `does`, such as sounding an alarm everywhere. */
export type StepAction = (state: GameState, events: SimEvent[]) => void;

/** Does what a quest step just reached names in its `does`. */
export function doStepActions(state: GameState, step: QuestStep, events: SimEvent[]): void {
  for (const name of step.does ?? []) state.behaviours.stepActions[name]?.(state, events);
}
