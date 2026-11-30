import type { GameContent } from '../../rules/content';
import type { When } from '../../rules/story-steps';
import type { Rule } from './story-runner';
import type { Person } from './talk';

/** The game's story, as the checks see it. */
export interface Story {
  people: Record<string, Person>;
  rules: readonly Rule[];
}

/**
 * Finds mistakes in the story that would only show in play, each named so it can be found: names of steps and people
 * that don't exist, people in the levels with nothing to say, and entries that can never be said because one before
 * them always is.
 */
export function checkStory(content: GameContent, story: Story): string[] {
  const problems: string[] = [];
  const steps = new Set(content.quest.flatMap((s) => (s.id ? [s.id] : [])));
  const kinds = new Set(content.levels.flatMap((l) => l.npcs.map((n) => n.kind)));
  const step = (where: string, id: string | undefined) => {
    if (id !== undefined && !steps.has(id)) problems.push(`${where}: no quest step is named "${id}"`);
  };
  const when = (where: string, w: When | undefined) => {
    if (!w) return;
    step(where, w.from);
    step(where, w.until);
    step(where, w.at);
    when(where, w.not);
  };

  for (const [kind, person] of Object.entries(story.people)) {
    if (!kinds.has(kind)) problems.push(`people: "${kind}" says things but isn't in any level`);
    let always = false;
    person.says.forEach((said, i) => {
      if (always) problems.push(`${person.title}: entry ${i + 1} is never said, since one before it always is`);
      when(person.title, said);
      if (!said.from && !said.until && !said.at && !said.not) always = true;
    });
  }
  for (const kind of kinds) if (!story.people[kind]) problems.push(`people: "${kind}" is in a level but says nothing`);

  story.rules.forEach((rule, i) => step(`rule ${i + 1} (on ${JSON.stringify(rule.on)})`, rule.on.reached));
  return problems;
}
