import type { GameState } from './state';

/**
 * Moves the story straight to `step`, as if every step before it had been reached: an enemy killed to reach one is
 * gone. For trying one part of a game without playing up to it.
 */
export function jumpToStep(state: GameState, step: number): void {
  const steps = state.rules.quest;
  state.quest = Math.max(0, Math.min(step, steps.length - 1));
  for (const reached of steps.slice(1, state.quest + 1)) {
    const trigger = reached.reachedBy;
    if (trigger?.type === 'kill') killedAlready(state, trigger.enemyKind);
  }
}

/** Takes away one enemy of `kind`, the one killing which reached a step. */
function killedAlready(state: GameState, kind: string): void {
  for (const ls of Object.values(state.levels)) {
    const at = ls.enemies.findIndex((e) => e.kind === kind && !e.dead);
    if (at >= 0) {
      ls.enemies.splice(at, 1);
      return;
    }
  }
}

/** Takes every enemy out of the game and stops camps refilling, for walking a place without being attacked. */
export function removeEnemies(state: GameState): void {
  for (const ls of Object.values(state.levels)) {
    ls.enemies.length = 0;
    delete ls.campRespawns;
  }
}
