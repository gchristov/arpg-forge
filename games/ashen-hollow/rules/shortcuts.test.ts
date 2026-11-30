import { describe, expect, it } from 'vitest';
import type { QuestStep } from './content';
import { jumpToStep, removeEnemies } from './shortcuts';
import { arena, OPEN_ROOM } from './testing';

function withQuest(quest: QuestStep[]) {
  const state = arena(OPEN_ROOM, { x: 2, y: 2 }, [{ kind: 'brute', x: 8, y: 8 }]);
  state.rules.quest = quest;
  return state;
}

describe('shortcuts', () => {

  it('takes away the enemy whose kill reached a step on the way', () => {
    const state = withQuest([{}, { reachedBy: { type: 'kill', enemyKind: 'brute' } }]);
    jumpToStep(state, 1);
    expect(state.levels.testRoom!.enemies).toEqual([]);
  });

  it('keeps a jump within the story', () => {
    const state = withQuest([{}, { reachedBy: { type: 'talk', npcKind: 'smith' } }]);
    jumpToStep(state, 9);
    expect(state.quest).toBe(1);
  });

  it('takes every enemy out and stops camps refilling', () => {
    const state = withQuest([{}]);
    state.levels.testRoom!.campRespawns = { everySeconds: 1, maxAlive: 3, minHeroDistance: 0, kinds: ['brute'] };
    removeEnemies(state);
    expect(Object.values(state.levels).every((ls) => ls.enemies.length === 0 && !ls.campRespawns)).toBe(true);
  });
});
