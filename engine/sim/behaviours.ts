import type { EnemyAbility } from './abilities';
import type { GameContent } from './content';
import type { HeroMove } from './hero-moves';
import type { StepAction } from './step-actions';
import type { WeaponAttack } from './weapon-attacks';

/**
 * A game's own code, by the names its content uses: what its enemy kinds, weapons, hero moves and quest steps do. Each
 * game's state carries its own, so two games never see each other's.
 */
export interface Behaviours {
  abilities: Record<string, EnemyAbility<unknown>>;
  weaponAttacks: Record<string, WeaponAttack<unknown>>;
  heroMoves: Record<string, HeroMove<unknown>>;
  stepActions: Record<string, StepAction>;
}

export function behavioursOf(content: Pick<GameContent, 'abilities' | 'weaponAttacks' | 'heroMoves' | 'stepActions'>): Behaviours {
  return {
    abilities: { ...content.abilities } as Record<string, EnemyAbility<unknown>>,
    weaponAttacks: { ...content.weaponAttacks } as Record<string, WeaponAttack<unknown>>,
    heroMoves: { ...content.heroMoves } as Record<string, HeroMove<unknown>>,
    stepActions: { ...content.stepActions },
  };
}
