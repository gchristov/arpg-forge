import { describe, expect, it } from 'vitest';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { DT } from '../rules/testing';
import { CARRIES, isCarrier, markCarriers } from './carriers';
import { partsArena, play } from './parts-testing';

/** `count` machines of `kind` appearing on U-7's level, with their wreck's part carried by `chance`. */
function appear(state: GameState, kind: string, chance: number, count: number) {
  state.rules.enemies[kind] = { ...state.rules.enemies[kind]!, abilities: { wreck: { part: 'claw', chance } } };
  const level = currentLevel(state);
  const machines = Array.from({ length: count }, (_, k) => makeEnemy(state, kind, 2 + (k % 15), 2 + Math.floor(k / 15) * 0.1, 1));
  level.enemies.push(...machines);
  return machines;
}

describe('carriers', () => {
  it('are rolled as each machine appears, by its kind\'s chance, the same for the same seed', () => {
    const roll = () => {
      const state = partsArena([]);
      const brutes = appear(state, 'brute', 0.3, 300);
      play(state, DT);
      return brutes.map(isCarrier);
    };
    const first = roll();
    const share = first.filter(Boolean).length / first.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.4);
    expect(roll()).toEqual(first);
  });

  it('come of every machine of a kind whose chance is 1, of none whose chance is 0, and of none with no part', () => {
    const state = partsArena([{ kind: 'brute', x: 7, y: 5.5 }, { kind: 'dummy', x: 7, y: 7 }, { kind: 'shooter', x: 7, y: 9 }]);
    play(state, DT);
    expect(currentLevel(state).enemies.map(isCarrier)).toEqual([true, false, false]);
  });

  it('are rolled once: a machine keeps what it was given', () => {
    const state = partsArena([]);
    const machines = appear(state, 'brute', 0.5, 40);
    play(state, DT);
    const given = machines.map(isCarrier);
    play(state, 1);
    expect(machines.map(isCarrier)).toEqual(given);
  });

  it('are every machine while machines can\'t die, which get their part back once it\'s taken', () => {
    const state = partsArena([{ kind: 'brute', x: 7, y: 5.5 }]);
    state.rules.enemies.brute = { ...state.rules.enemies.brute!, abilities: { wreck: { part: 'claw', chance: 0 } } };
    const [brute] = currentLevel(state).enemies;
    state.deathless.enemies = true;
    markCarriers(state);
    expect(isCarrier(brute!)).toBe(true);
    brute!.memory[CARRIES] = 0;
    markCarriers(state);
    expect(isCarrier(brute!)).toBe(true);
  });
});
