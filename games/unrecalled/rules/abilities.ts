import type { EnemyType, GameContent } from './content';
import type { Enemy, GameState, LevelState, SimEvent } from './state';

/** What an ability gets whenever it's asked about one enemy that has it. */
export interface AbilityContext<Settings> {
  state: GameState;
  level: LevelState;
  enemy: Enemy;
  type: EnemyType;
  events: SimEvent[];
  /** This enemy kind's settings for the ability, from its `abilities`. */
  settings: Settings;
  /** What the ability keeps on this one enemy between steps, starting empty. */
  memory: Record<string, number>;
}

/** What an ability gets each step an enemy that has it is fighting the hero. */
export interface AbilityTurn<Settings> extends AbilityContext<Settings> {
  /** How far the enemy is from the hero. */
  distance: number;
  /** Whether the enemy can see the hero, close enough to notice them. */
  sees: boolean;
  dt: number;
}

/**
 * Something an enemy can do or be beyond chasing and attacking, such as machines that take the hero
 * for one of their own. The engine runs each ability an enemy kind lists, by name, without knowing what it does; a
 * game that wants one defines it in its extensions and hands it over in its content's `abilities`, which its state
 * carries in its `behaviours`.
 */
export interface EnemyAbility<Settings = never> {
  /** Each step the enemy is fighting the hero. */
  fight?(turn: AbilityTurn<Settings>): void;
  /** Each time the enemy is hurt. */
  hurt?(hit: AbilityContext<Settings>): void;
  /** The least health a hit leaves the enemy with, such as a machine kept standing for a finisher; 0 for none. */
  leastHealth?(hit: AbilityContext<Settings>): number;
  /** The kinds of enemy it can bring into the world, so content checks know they appear. */
  bringsIn?(settings: Settings): string[];
  /** Mistakes in an enemy kind's settings for it, for the content checks. */
  check?(settings: Settings, content: GameContent): string[];
}

function eachAbility(state: GameState, type: EnemyType, run: (ability: EnemyAbility<unknown>, settings: unknown) => void): void {
  if (!type.abilities) return;
  for (const [name, settings] of Object.entries(type.abilities)) {
    const ability = state.behaviours.abilities[name];
    if (ability) run(ability, settings);
  }
}

/** Runs each of the enemy's abilities for one step of its fight. */
export function fightWithAbilities(state: GameState, level: LevelState, enemy: Enemy, type: EnemyType, distance: number, sees: boolean, dt: number, events: SimEvent[]): void {
  eachAbility(state, type, (a, settings) => a.fight?.({ state, level, enemy, type, distance, sees, dt, events, settings, memory: enemy.memory }));
}

/** Tells each of the enemy's abilities it was hurt. */
export function hurtWithAbilities(state: GameState, level: LevelState, enemy: Enemy, type: EnemyType, events: SimEvent[]): void {
  eachAbility(state, type, (a, settings) => a.hurt?.({ state, level, enemy, type, events, settings, memory: enemy.memory }));
}

/** The least health a hit leaves the enemy with, by the most any of its abilities keeps it at; 0 for none. */
export function leastHealthWithAbilities(state: GameState, level: LevelState, enemy: Enemy, type: EnemyType, events: SimEvent[]): number {
  let least = 0;
  eachAbility(state, type, (a, settings) => {
    least = Math.max(least, a.leastHealth?.({ state, level, enemy, type, events, settings, memory: enemy.memory }) ?? 0);
  });
  return least;
}
