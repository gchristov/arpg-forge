import { describe, expect, it } from 'vitest';
import { mapFromRows } from '../../../engine/world/testing';
import { damageEnemy } from './combat';
import type { GameContent } from './content';
import type { Level } from './level';
import { createGameState } from './setup';
import { currentLevel, type GameState } from './state';
import { ofType, run, TEST_ENEMIES, TEST_HERO } from './testing';

/** A long hall, the hero in its middle, a crowd of two brutes at each end, coming back 10 s on, clear of 4 tiles. */
function hall(): GameState {
  const level: Level = {
    id: 'hall', name: 'hall', subtitle: '', map: mapFromRows(Array.from({ length: 6 }, () => '.'.repeat(60))),
    start: { x: 30.5, y: 2.5 }, portals: [], lights: [], structures: [],
  };
  const crowd = (id: string, x: number) => ({ id, spawns: [{ kind: 'brute', x, y: 2.5 }, { kind: 'brute', x: x + 1, y: 2.5 }] });
  const content: GameContent = {
    levels: [{ level, spawns: [], crowds: [crowd('west', 8.5), crowd('east', 51.5)] }], startLevel: 'hall',
    hero: TEST_HERO, enemies: TEST_ENEMIES, crowdReturn: { seconds: 10, clearance: 4 },
  };
  const state = createGameState(content, 1);
  state.hero.hp = state.hero.maxHp = 1e9;
  return state;
}

const crowdOf = (state: GameState, id: string) => currentLevel(state).crowds.find((c) => c.id === id)!;
const membersOf = (state: GameState, id: string) =>
  currentLevel(state).enemies.filter((e) => crowdOf(state, id).members.includes(e.id));

/** Kills every enemy of the crowd `id`, or all but `spare` of them. */
function wipe(state: GameState, id: string, spare = 0): void {
  for (const e of membersOf(state, id).slice(spare)) damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
}

describe('crowds', () => {
  it('spawn with the level, each enemy its crowd\'s member', () => {
    const state = hall();
    expect(membersOf(state, 'west').map((e) => [e.x, e.y])).toEqual([[8.5, 2.5], [9.5, 2.5]]);
    expect(membersOf(state, 'east').map((e) => [e.x, e.y])).toEqual([[51.5, 2.5], [52.5, 2.5]]);
  });

  it('come back at their spots once wiped out, after the wait and not before, leaving the other crowds as they are', () => {
    const state = hall();
    const east = membersOf(state, 'east');
    const fallen = membersOf(state, 'west');
    wipe(state, 'west');
    expect(ofType(run(state, 9.9), 'EnemySpawned')).toEqual([]);
    const back = ofType(run(state, 0.2), 'EnemySpawned');
    expect(back.map((e) => [e.kind, e.x, e.y, e.crowd])).toEqual([['brute', 8.5, 2.5, 'west'], ['brute', 9.5, 2.5, 'west']]);
    const west = membersOf(state, 'west');
    expect(west.map((e) => [e.id, e.dead, e.hp === e.maxHp])).toEqual(back.map((e) => [e.enemyId, false, true]));
    expect(west.some((e) => fallen.includes(e))).toBe(false);
    expect(membersOf(state, 'east')).toEqual(east);
  });

  it('wait while the hero stands near their spots, and come back once it walks off', () => {
    const state = hall();
    wipe(state, 'west');
    state.hero.x = state.hero.prevX = 12.5;
    expect(ofType(run(state, 20), 'EnemySpawned')).toEqual([]);
    state.hero.x = state.hero.prevX = 30.5;
    expect(ofType(run(state, 0.1), 'EnemySpawned')).toHaveLength(2);
  });

  it('never come back while one of their enemies stands', () => {
    const state = hall();
    wipe(state, 'west', 1);
    expect(ofType(run(state, 20), 'EnemySpawned')).toEqual([]);
    expect(membersOf(state, 'west').filter((e) => !e.dead)).toHaveLength(1);
  });

  it('wait while a body of theirs still lies where it fell, the wait starting once the last is gone', () => {
    const state = hall();
    const fallen = membersOf(state, 'west');
    wipe(state, 'west');
    for (const e of fallen) e.remainsFor = 5;
    expect(ofType(run(state, 14.9), 'EnemySpawned')).toEqual([]);
    expect(ofType(run(state, 0.2), 'EnemySpawned')).toHaveLength(2);
  });

  it('never come back when the game doesn\'t say how', () => {
    const state = hall();
    delete state.rules.crowdReturn;
    wipe(state, 'west');
    expect(ofType(run(state, 20), 'EnemySpawned')).toEqual([]);
  });
});
