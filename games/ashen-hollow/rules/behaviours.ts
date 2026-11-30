import type { EnemyAbility } from './abilities';
import type { GameContent } from './content';

/** The game's own code, by the names its content uses: what its enemy kinds can do. */
export interface Behaviours {
  abilities: Record<string, EnemyAbility<unknown>>;
}

export function behavioursOf(content: Pick<GameContent, 'abilities'>): Behaviours {
  return { abilities: { ...content.abilities } as Record<string, EnemyAbility<unknown>> };
}
