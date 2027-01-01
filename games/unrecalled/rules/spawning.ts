import { range } from '../../../engine/core/rng';
import type { EnemySpawn } from './content';
import { enemyMaxHp } from './enemy-strength';
import { MOVES } from './moves/names';
import { stillMove } from './moves/runner';
import type { Enemy, GameState, LevelState } from './state';

/** Puts the enemy a level's content places into the level. */
export function spawnEnemy(state: GameState, ls: LevelState, spawn: EnemySpawn): void {
  ls.enemies.push(makeEnemy(state, spawn.kind, spawn.x, spawn.y, spawn.strength ?? ls.enemyStrength));
}

/** A new enemy of `kind` at `x`, `y`, as tough as `strength` (see `enemy-strength.ts`) makes it there. */
export function makeEnemy(state: GameState, kind: string, x: number, y: number, strength: number): Enemy {
  const type = state.rules.enemies[kind];
  if (!type) throw new Error(`unknown enemy kind: ${kind}`);
  const hp = enemyMaxHp(state, { kind, strength });
  return {
    id: state.nextId++, kind, x, y, prevX: x, prevY: y, r: type.radius,
    facingX: range(state.rng, -1, 1), facingY: 1, moving: false, path: null,
    homeX: x, homeY: y, hp, maxHp: hp, mode: 'idle',
    attackCooldown: range(state.rng, 0.4, 1), move: stillMove(MOVES.stand, state.time),
    wanderTimer: range(state.rng, 1, 4), wanderX: x, wanderY: y, repathTimer: 0,
    dead: false, deadFor: 0, remainsFor: 0, memory: {}, rootedFor: 0, stunnedFor: 0, slideX: 0, slideY: 0,
    strength, strayedFor: 0,
  };
}
