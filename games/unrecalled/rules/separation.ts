import { moveBody } from '../../../engine/world/collision';
import { currentLevel, type Actor, type GameState } from './state';

/** The hero gives way less than enemies do; NPCs don't move at all. */
const HERO_WEIGHT = 0.4;

const bodies: Actor[] = [];
const weights: number[] = [];

/**
 * Pushes overlapping bodies apart, each by its weight's share of the overlap; while `heroPassesEnemies`, the hero and
 * enemies pass through each other.
 */
export function separateBodies(state: GameState, heroPassesEnemies = false): void {
  const ls = currentLevel(state);
  const { map } = ls.level;
  bodies.length = 0;
  weights.length = 0;
  bodies.push(state.hero);
  weights.push(HERO_WEIGHT);
  for (const n of ls.npcs) {
    bodies.push(n);
    weights.push(0);
  }
  for (const e of ls.enemies) {
    if (e.dead) continue;
    bodies.push(e);
    weights.push(1);
  }
  const firstEnemy = 1 + ls.npcs.length;
  for (let a = 0; a < bodies.length; a++) {
    for (let b = a + 1; b < bodies.length; b++) {
      if (heroPassesEnemies && a === 0 && b >= firstEnemy) continue;
      const A = bodies[a]!;
      const B = bodies[b]!;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const d = Math.hypot(dx, dy);
      const min = A.r + B.r;
      if (d >= min || d <= 1e-4) continue;
      const push = (min - d) / 2;
      const nx = (dx / d) * push;
      const ny = (dy / d) * push;
      moveBody(map, A, -nx * weights[a]!, -ny * weights[a]!);
      moveBody(map, B, nx * weights[b]!, ny * weights[b]!);
    }
  }
}
