import { currentLevel, type GameState, type SimEvent } from '../../rules/state';
import type { ConversationView } from './conversation-view';
import { talkTo, type Person } from './talk';

/** What a story rule does, in order. */
export type Action =
  | { banner: string; subtitle?: string; seconds?: number; delay?: number }
  | { sound: string };

/** When the quest reaches the step `on.reached`, do the actions. `Step` narrows the step names to the game's own. */
export interface Rule<Step extends string = string> {
  on: { reached: Step };
  do: readonly Action[];
}

/** What running a story needs from the game. */
export interface StoryParts {
  state: GameState;
  conversation: ConversationView;
  people: Record<string, Person>;
  banner(title: string, subtitle: string, seconds: number): void;
  sound(name: string): void;
}

/** Runs the game's story: shows what people say when talked to, and does what the rules say as the quest moves on. */
export class StoryRunner {
  constructor(
    private readonly rules: readonly Rule[],
    private readonly parts: StoryParts,
  ) {}

  /** Opens what the person with this id says, as things stood at `quest`. */
  talk(npcId: number, quest = this.parts.state.quest): void {
    const { state, people, conversation } = this.parts;
    const npc = currentLevel(state).npcs.find((n) => n.id === npcId);
    const person = npc && people[npc.kind];
    const talk = person && talkTo(person, state, quest);
    if (talk) conversation.show(talk, npcId);
  }

  react(events: SimEvent[]): void {
    const fired: Rule[] = [];
    for (const e of events) {
      if (e.type === 'Talked') this.talk(e.npcId, e.questBefore);
      if (e.type !== 'QuestAdvanced') continue;
      const id = this.parts.state.rules.quest[e.step]?.id;
      if (id) fired.push(...this.rules.filter((r) => r.on.reached === id));
    }
    for (const rule of fired) this.perform(rule.do);
  }

  private perform(actions: readonly Action[]): void {
    const { parts } = this;
    for (const a of actions) {
      if ('banner' in a) {
        const show = () => parts.banner(a.banner, a.subtitle ?? '', a.seconds ?? 3);
        if (a.delay) setTimeout(show, a.delay * 1000);
        else show();
      } else parts.sound(a.sound);
    }
  }
}
