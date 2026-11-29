import { describe, expect, it } from 'vitest';
import type { EnemyAbility } from './abilities';
import { arena, OPEN_ROOM, run, withBehaviours } from './testing';

describe('behaviours', () => {
  it("belong to each game's state, so two games using the same name each run their own", () => {
    const heard: string[] = [];
    const shout = (word: string): EnemyAbility => ({
      idle: () => {
        heard.push(word);
        return 'asUsual';
      },
    });
    const game = (word: string) => {
      const state = withBehaviours(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 9.5, y: 5.5 }]), {
        abilities: { shout: shout(word) },
      });
      state.rules.enemies = { ...state.rules.enemies, dummy: { ...state.rules.enemies.dummy!, abilities: { shout: {} } } };
      return state;
    };
    const first = game('first');
    const second = game('second');
    run(first, 1 / 60);
    run(second, 1 / 60);
    run(first, 1 / 60);
    expect(heard).toEqual(['first', 'second', 'first']);
  });
});
