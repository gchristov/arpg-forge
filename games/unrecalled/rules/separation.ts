import { moveBody } from '../../../engine/world/collision';
import { currentLevel, type Actor, type GameState } from './state';

const bodies: Actor[] = [];
/** How much of half the overlap each body takes: 1 each for two machines, the hero 2, the whole of it. */
const weights: number[] = [];

function addStanding(actors: readonly (Actor & { dead: boolean })[]): void {
  for (const e of actors) {
    if (e.dead) continue;
    bodies.push(e);
    weights.push(1);
  }
}

/**
 * Pushes overlapping bodies apart: two machines each by half the overlap, and the hero out of a machine by the whole of
 * it, the machine standing its ground, so the hero can't shove machines about by walking into them.
 */
export function separateBodies(state: GameState): void {
  const ls = currentLevel(state);
  const { map } = ls.level;
  bodies.length = 0;
  weights.length = 0;
  bodies.push(state.hero);
  weights.push(2);
  addStanding(ls.enemies);
  addStanding(ls.allies);
  for (let a = 0; a < bodies.length; a++) {
    for (let b = a + 1; b < bodies.length; b++) {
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
      // The hero, first in the list, takes the whole overlap; the machine it meets doesn't move.
      if (a !== 0) moveBody(map, B, nx * weights[b]!, ny * weights[b]!);
    }
  }
}
