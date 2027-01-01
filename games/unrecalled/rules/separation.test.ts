import { describe, expect, it } from 'vitest';
import { makeEnemy } from './spawning';
import { separateBodies } from './separation';
import { currentLevel } from './state';
import { arena } from './testing';

const OPEN = Array.from({ length: 10 }, () => '.'.repeat(10));

describe('separateBodies', () => {
  it('moves only the hero out of a machine it walks into, the machine standing its ground', () => {
    const state = arena(OPEN, { x: 4.5, y: 4.5 }, [{ kind: 'brute', x: 4.9, y: 4.5 }]);
    const [machine] = currentLevel(state).enemies;
    const from = { x: machine!.x, y: machine!.y };
    for (let i = 0; i < 10; i++) separateBodies(state);
    expect([machine!.x, machine!.y]).toEqual([from.x, from.y]);
    expect(machine!.x - state.hero.x).toBeCloseTo(state.hero.r + machine!.r, 3);
  });

  it('pushes two machines apart, each by half', () => {
    const state = arena(OPEN, { x: 1.5, y: 1.5 }, []);
    const ls = currentLevel(state);
    const a = makeEnemy(state, 'brute', 5, 5, 1);
    const b = makeEnemy(state, 'brute', 5.2, 5, 1);
    ls.enemies.push(a, b);
    separateBodies(state);
    expect(a.x - 5).toBeCloseTo(-(b.x - 5.2), 6);
    expect(b.x - a.x).toBeCloseTo(a.r + b.r, 6);
  });
});
