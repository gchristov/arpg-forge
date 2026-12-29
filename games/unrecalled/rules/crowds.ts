import { dist } from '../../../engine/core/math';
import type { Crowd } from './content';
import { makeEnemy } from './spawning';
import { currentLevel, type CrowdState, type GameState, type LevelState, type SimEvent } from './state';

/** A level's crowd as it starts, before its enemies are spawned. */
export const newCrowd = (crowd: Crowd): CrowdState => ({ ...crowd, members: [], goneFor: 0 });

/** Spawns every enemy of a crowd at its spot, as its members from now on, telling of each if `events` are given. */
export function spawnCrowd(state: GameState, ls: LevelState, crowd: CrowdState, events?: SimEvent[]): void {
  crowd.goneFor = 0;
  crowd.members = crowd.spawns.map((s) => {
    const enemy = makeEnemy(state, s.kind, s.x, s.y, s.strength ?? ls.enemyStrength);
    ls.enemies.push(enemy);
    events?.push({ type: 'EnemySpawned', enemyId: enemy.id, kind: enemy.kind, x: enemy.x, y: enemy.y, crowd: crowd.id });
    return enemy.id;
  });
}

/**
 * Takes every enemy off the hero's level, standing or fallen, with the shots in the air, and spawns its crowds afresh,
 * telling of each.
 */
export function resetCrowds(state: GameState, events: SimEvent[]): void {
  const ls = currentLevel(state);
  ls.enemies.length = 0;
  state.projectiles.length = 0;
  for (const crowd of ls.crowds) spawnCrowd(state, ls, crowd, events);
}

/**
 * Brings back each crowd on the hero's level wiped out, every one of its enemies gone: dead, and their bodies faded
 * away, by the rules' `crowdReturn`: once they have all been gone that long, and the hero is far enough from every
 * spot, the whole crowd spawns again at its spots. A crowd with any enemy standing, or any body still lying where it
 * fell (`remainsFor`), waits afresh.
 */
export function updateCrowds(state: GameState, dt: number, events: SimEvent[]): void {
  const rules = state.rules.crowdReturn;
  if (!rules) return;
  const ls = currentLevel(state);
  const { hero } = state;
  for (const crowd of ls.crowds) {
    const standing = ls.enemies.some((e) => (!e.dead || e.deadFor < e.remainsFor) && crowd.members.includes(e.id));
    crowd.goneFor = standing ? 0 : crowd.goneFor + dt;
    if (standing || crowd.goneFor < rules.seconds) continue;
    if (crowd.spawns.some((s) => dist(s.x, s.y, hero.x, hero.y) <= rules.clearance)) continue;
    spawnCrowd(state, ls, crowd, events);
  }
}
