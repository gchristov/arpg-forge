import { describe, expect, it } from 'vitest';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { DT } from '../rules/testing';
import { CARRIES, countCarriers, isCarrier, markCarriers, partCarried } from './carriers';
import { floorParts, PART_SIGNALS } from './parts';
import { ofType } from '../rules/testing';
import { unrecalled } from './unrecalled-state';
import { partsArena, play } from './parts-testing';
import { machineLook } from '../play/world-view';

/** `count` machines of `kind` appearing on U-7's level, each carrying a part by `chance`. */
function appear(state: GameState, kind: string, chance: number, count: number) {
  state.rules.enemies[kind] = { ...state.rules.enemies[kind]!, abilities: { carrier: { chance } } };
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

  it('carry the thrusters, the plasma blade, plating or the palm blast, chosen at random as each is marked, the same for the same seed', () => {
    const roll = (seed: number) => {
      const state = partsArena([]);
      state.rng.state = seed;
      const brutes = appear(state, 'brute', 1, 80);
      play(state, DT);
      return brutes.map(partCarried);
    };
    const first = roll(7);
    const counts = (['thrusters', 'plasmaBlade', 'plating', 'palmBlast'] as const).map((id) => first.filter((part) => part === id).length);
    expect(counts.reduce((sum, n) => sum + n, 0)).toBe(first.length);
    for (const count of counts) expect(count).toBeGreaterThan(8);
    expect(roll(7)).toEqual(first);
    expect(roll(8)).not.toEqual(first);
  });

  it('drop their part where they fall when they leave no wreck to keep it', () => {
    const state = partsArena([{ kind: 'brute', x: 8, y: 7 }]);
    play(state, DT);
    const [brute] = currentLevel(state).enemies;
    const part = partCarried(brute!);
    // Killed outright, with no wrecks in these rules.
    brute!.hp = 0;
    brute!.dead = true;
    const events = play(state, DT);
    expect(ofType(events, 'Signal').map((s) => s.name)).toContain(PART_SIGNALS.dropped);
    expect(floorParts(state).map((p) => [p.part, p.x, p.y])).toEqual([[part, brute!.x, brute!.y]]);
    expect(partCarried(brute!)).toBeNull();
  });

  it('come of every machine of a kind whose chance is 1, of none whose chance is 0, which carry nothing, and of none with no part', () => {
    const state = partsArena([{ kind: 'brute', x: 7, y: 5.5 }, { kind: 'dummy', x: 7, y: 7 }, { kind: 'shooter', x: 7, y: 9 }]);
    play(state, DT);
    expect(currentLevel(state).enemies.map(isCarrier)).toEqual([true, false, false]);
    expect(partCarried(currentLevel(state).enemies[1]!)).toBeNull();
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
    state.rules.enemies.brute = { ...state.rules.enemies.brute!, abilities: { carrier: { chance: 0 } } };
    const [brute] = currentLevel(state).enemies;
    state.deathless.enemies = true;
    markCarriers(state, []);
    expect(isCarrier(brute!)).toBe(true);
    brute!.memory[CARRIES] = 0;
    markCarriers(state, []);
    expect(isCarrier(brute!)).toBe(true);
  });

  it('are counted on a level that counts them, rather than rolled, and rolled again where it doesn\'t', () => {
    const state = partsArena([]);
    countCarriers(state, state.levelId, 4);
    const counted = appear(state, 'brute', 0.5, 8);
    play(state, DT);
    expect(counted.map(isCarrier)).toEqual([false, false, false, true, false, false, false, true]);
    delete unrecalled(state).countedCarriers[state.levelId];
    const rolled = appear(state, 'brute', 0.5, 40);
    play(state, DT);
    const share = rolled.filter(isCarrier).length / rolled.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.8);
  });

  it('are counted only among machines with a part', () => {
    const state = partsArena([{ kind: 'dummy', x: 3, y: 3 }, { kind: 'brute', x: 7, y: 5.5 }, { kind: 'brute', x: 7, y: 7 }]);
    state.rules.enemies.dummy = { ...state.rules.enemies.dummy!, abilities: {} };
    countCarriers(state, state.levelId, 2);
    play(state, DT);
    expect(currentLevel(state).enemies.map(isCarrier)).toEqual([false, false, true]);
  });

  it('look like any other machine of their kind, drawn in their kind\'s own look', () => {
    const state = partsArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'dummy', x: 8, y: 7 }]);
    play(state, DT);
    const [carrier, ordinary] = currentLevel(state).enemies;
    expect([isCarrier(carrier!), isCarrier(ordinary!)]).toEqual([true, false]);
    expect([machineLook(carrier!), machineLook(ordinary!)]).toEqual(['brute', 'dummy']);
  });
});
