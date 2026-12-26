import type { Crowd } from './content';
import { makeEnemy } from './spawning';
import { currentLevel, type CrowdState, type GameState, type LevelState } from './state';

/** A level's crowd as it starts, before its enemies are spawned. */
export const newCrowd = (crowd: Crowd): CrowdState => ({ ...crowd, members: [] });

/** Spawns every enemy of a crowd at its spot, as its members from now on. */
export function spawnCrowd(state: GameState, ls: LevelState, crowd: CrowdState): void {
  crowd.members = crowd.spawns.map((s) => {
    const enemy = makeEnemy(state, s.kind, s.x, s.y, s.strength ?? ls.enemyStrength);
    ls.enemies.push(enemy);
    return enemy.id;
  });
}

/** Takes every enemy off the hero's level, standing or fallen, with the shots in the air, and spawns its crowds afresh. */
export function resetCrowds(state: GameState): void {
  const ls = currentLevel(state);
  ls.enemies.length = 0;
  state.projectiles.length = 0;
  for (const crowd of ls.crowds) spawnCrowd(state, ls, crowd);
}
