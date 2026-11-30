import type { EnemyType } from './content';
import type { Enemy, GameState, LevelState, SimEvent } from './state';

/** What an ability gets each step an enemy that has it is fighting the hero. */
export interface AbilityTurn<Settings> {
  state: GameState;
  level: LevelState;
  enemy: Enemy;
  type: EnemyType;
  events: SimEvent[];
  /** This enemy kind's settings for the ability, from its `abilities`. */
  settings: Settings;
  /** What the ability keeps on this one enemy between steps, starting empty. */
  memory: Record<string, number>;
  /** How far the enemy is from the hero. */
  distance: number;
  /** Whether the enemy can see the hero, close enough to notice them. */
  sees: boolean;
  dt: number;
}

/**
 * Something an enemy can do beyond chasing and attacking, such as a boss's slam. The rules run each ability an enemy
 * kind lists, by name, without knowing what it does; the game defines it in its extensions and hands it over in its
 * content's `abilities`, which its state carries in its `behaviours`.
 */
export interface EnemyAbility<Settings = never> {
  /** Each step the enemy is fighting the hero. */
  fight(turn: AbilityTurn<Settings>): void;
  /** The kinds of enemy it can bring into the world, so content checks know they appear. */
  bringsIn?(settings: Settings): string[];
}

/** Runs each of the enemy's abilities for one step of its fight. */
export function fightWithAbilities(state: GameState, level: LevelState, enemy: Enemy, type: EnemyType, distance: number, sees: boolean, dt: number, events: SimEvent[]): void {
  if (!type.abilities) return;
  for (const [name, settings] of Object.entries(type.abilities)) {
    state.behaviours.abilities[name]?.fight({ state, level, enemy, type, distance, sees, dt, events, settings, memory: enemy.memory });
  }
}
