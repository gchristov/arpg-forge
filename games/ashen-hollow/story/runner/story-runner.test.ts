import { describe, expect, it } from 'vitest';
import { arena, OPEN_ROOM } from '../../rules/testing';
import type { GameState, SimEvent } from '../../rules/state';
import type { ConversationView } from './conversation-view';
import { StoryRunner, type Rule } from './story-runner';
import type { Talk } from './talk';

/** A runner over a small story, recording what it shows, plays and puts across the screen. */
function setUp(rules: Rule[]) {
  const state: GameState = arena(OPEN_ROOM, { x: 2.5, y: 2.5 });
  state.rules.quest = [{ id: 'start' }, { id: 'asked' }, { id: 'done' }];
  state.levels.testRoom!.npcs.push({ ...state.hero, id: 77, kind: 'elder', name: 'Elder' } as never);
  const said: string[] = [];
  const shown: Talk[] = [];
  const conversation = { show: (talk: Talk) => shown.push(talk) } as unknown as ConversationView;
  const runner = new StoryRunner(rules, {
    state,
    conversation,
    people: { elder: { title: 'Elder', says: [{ at: 'start', text: 'Help us.' }, { text: 'Thank you.' }] } },
    banner: (title, subtitle, seconds) => said.push(`[${title} / ${subtitle} / ${seconds}]`),
    sound: (name) => said.push(`(${name})`),
  });
  return { state, runner, said, shown };
}

describe('story runner', () => {
  it('does the actions of the rules for a step, in order, when the quest reaches it', () => {
    const { state, runner, said } = setUp([
      { on: { reached: 'asked' }, do: [{ sound: 'bell' }, { banner: 'Asked', subtitle: 'Go on.' }] },
      { on: { reached: 'done' }, do: [{ sound: 'never' }] },
    ]);
    state.quest = 1;
    runner.react([{ type: 'QuestAdvanced', step: 1 }]);
    expect(said).toEqual(['(bell)', '[Asked / Go on. / 3]']);
  });

  it('opens what someone says when they\'re talked to, as things stood before talking moved the story on', () => {
    const { state, runner, shown } = setUp([]);
    state.quest = 1;
    runner.react([{ type: 'Talked', npcId: 77, kind: 'elder', name: 'Elder', questBefore: 0 } as SimEvent, { type: 'QuestAdvanced', step: 1 }]);
    runner.talk(77);
    expect(shown.map((t) => t.text)).toEqual(['Help us.', 'Thank you.']);
  });
});
