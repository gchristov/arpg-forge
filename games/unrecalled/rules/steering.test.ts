import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../engine/core/math';
import { currentLevel, type Command, type GameState } from './state';
import { step } from './step';
import { arena, DT, OPEN_ROOM } from './testing';

/** Runs the rules for `seconds` steering `steer` all along, sending `commands` on the first step. */
function steer(state: GameState, seconds: number, direction: Vec2 | null, commands: Command[] = []): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) step(state, { commands: i === 0 ? commands : [], held: null, steer: direction }, DT);
}

describe('steering', () => {
  it('walks the hero the way it steers, at its full speed however lightly', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
    steer(state, 1, { x: 0, y: 0.4 });
    expect(state.hero.x).toBeCloseTo(5.5, 1);
    expect(state.hero.y - 5.5).toBeCloseTo(state.rules.hero.speed, 0);
    expect(state.hero.facingY).toBeGreaterThan(0.9);
  });

  it('stops the hero within a step of letting go', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
    steer(state, 0.5, { x: 1, y: 0 });
    const x = state.hero.x;
    steer(state, 0.5, null);
    expect(state.hero.x - x).toBeLessThan(0.1);
    expect(state.hero.moving).toBe(false);
  });

  it('slides along a wall rather than stopping at it', () => {
    const rows = ['#'.repeat(10), ...Array.from({ length: 8 }, () => '#........#'), '#'.repeat(10)];
    const state = arena(rows, { x: 2.5, y: 1.5 });
    steer(state, 1, { x: 0.7, y: -0.7 });
    expect(state.hero.x).toBeGreaterThan(3.5);
  });

  it('lets go of the machine the hero was fighting, once a swing under way has finished', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 6.3, y: 5.5 }]);
    const dummy = currentLevel(state).enemies[0]!;
    steer(state, 0.1, null, [{ type: 'attack', enemyId: dummy.id }]);
    expect(state.hero.swing).toBeGreaterThanOrEqual(0);
    steer(state, 1, { x: -1, y: 0 });
    expect(state.hero.targetId).toBe(null);
    expect(state.hero.x).toBeLessThan(5);
  });
});
