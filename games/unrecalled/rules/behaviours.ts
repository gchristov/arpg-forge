import type { EnemyAbility } from './abilities';
import type { EnemyBrain } from './enemy-brain';
import type { GameContent } from './content';
import type { HeroMove } from './hero-moves';
import type { WeaponAttack } from './weapon-attacks';

/**
 * A game's own code, by the names its content uses: what runs its enemy kinds and what they can do, and what the
 * hero's own attack and moves do. Each game's state carries its own, so two games never see each other's.
 */
export interface Behaviours {
  abilities: Record<string, EnemyAbility<unknown>>;
  brains: Record<string, EnemyBrain<unknown>>;
  weaponAttacks: Record<string, WeaponAttack<unknown>>;
  heroMoves: Record<string, HeroMove<unknown>>;
}

export function behavioursOf(content: Pick<GameContent, 'abilities' | 'brains' | 'weaponAttacks' | 'heroMoves'>): Behaviours {
  return {
    abilities: { ...content.abilities } as Record<string, EnemyAbility<unknown>>,
    brains: { ...content.brains } as Record<string, EnemyBrain<unknown>>,
    weaponAttacks: { ...content.weaponAttacks } as Record<string, WeaponAttack<unknown>>,
    heroMoves: { ...content.heroMoves } as Record<string, HeroMove<unknown>>,
  };
}
