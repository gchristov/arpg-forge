import { dist } from '../../../engine/core/math';
import { range } from '../../../engine/core/rng';
import { isSolidAt } from '../../../engine/world/tile-map';
import type { Camp } from './content';
import type { Enemy, GameState, LevelState } from './state';

/** A new enemy of `kind` at `x`, `y`. */
export function makeEnemy(state: GameState, kind: string, x: number, y: number): Enemy {
  const type = state.rules.enemies[kind];
  if (!type) throw new Error(`unknown enemy kind: ${kind}`);
  const { hp } = type;
  return {
    id: state.nextId++, kind, x, y, prevX: x, prevY: y, r: type.radius,
    facingX: range(state.rng, -1, 1), facingY: 1, moving: false, path: null,
    homeX: x, homeY: y, hp, maxHp: hp, mode: 'idle',
    attackCooldown: range(state.rng, 0.4, 1), windUp: -1, swing: -1,
    wanderTimer: range(state.rng, 1, 4), wanderX: x, wanderY: y, repathTimer: 0,
    dead: false, deadFor: 0, memory: {}, stunnedFor: 0, slideX: 0, slideY: 0,
  };
}

/** Scatters a group of `kind` within 2.6 tiles of the camp's centre, on free ground and not on top of the fire. */
export function spawnCamp(state: GameState, ls: LevelState, kind: string, camp: Camp): void {
  const count = state.rules.enemies[kind]?.groupSize ?? 1;
  const cx = camp.tx + 0.5;
  const cy = camp.ty + 0.5;
  for (let k = 0; k < count; k++) {
    for (let tries = 0; tries < 20; tries++) {
      const x = cx + range(state.rng, -2.6, 2.6);
      const y = cy + range(state.rng, -2.6, 2.6);
      if (!isSolidAt(ls.level.map, x, y) && dist(x, y, cx, cy) > 1.1) {
        ls.enemies.push(makeEnemy(state, kind, x, y));
        break;
      }
    }
  }
}

