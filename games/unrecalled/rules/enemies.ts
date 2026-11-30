import { dist, lerp } from '../../../engine/core/math';
import { brainOf } from './enemy-brain';
import { currentLevel, type Enemy, type GameState, type LevelState, type SimEvent } from './state';

/** The dead are removed once their fade is over: this long after they've remained as long as a game keeps them. */
const CORPSE_SECONDS = 1;

/** Every enemy on the hero's level acts, then the dead whose fade is over are cleared away. */
export function updateEnemies(state: GameState, dt: number, events: SimEvent[]): void {
  moveEnemies(state, dt, events);
  removeFadedEnemies(state);
}

/** Every enemy on the hero's level acts for one step, by its kind's brain; the dead lie still. */
export function moveEnemies(state: GameState, dt: number, events: SimEvent[]): void {
  const ls = currentLevel(state);
  for (const e of ls.enemies) updateEnemy(state, ls, e, dt, events);
}

/** Clears away the dead on the hero's level whose fade is over. */
export function removeFadedEnemies(state: GameState): void {
  const ls = currentLevel(state);
  for (let k = ls.enemies.length - 1; k >= 0; k--) {
    const e = ls.enemies[k]!;
    if (e.dead && e.deadFor > e.remainsFor + CORPSE_SECONDS) ls.enemies.splice(k, 1);
  }
}

function updateEnemy(state: GameState, level: LevelState, enemy: Enemy, dt: number, events: SimEvent[]): void {
  if (enemy.dead) {
    enemy.deadFor += dt;
    return;
  }
  const type = state.rules.enemies[enemy.kind]!;
  const { brain, settings } = brainOf(state, type);
  brain.update({ state, level, enemy, type, dt, events, settings, memory: enemy.memory, distance: 0, sees: false, rooted: false });
}

/** NPCs turn to look at the hero when close. */
export function updateNpcs(state: GameState): void {
  const { hero } = state;
  for (const n of currentLevel(state).npcs) {
    if (dist(n.x, n.y, hero.x, hero.y) >= 3) continue;
    n.facingX = lerp(n.facingX, hero.x - n.x, 0.05);
    n.facingY = lerp(n.facingY, hero.y - n.y, 0.05);
  }
}

