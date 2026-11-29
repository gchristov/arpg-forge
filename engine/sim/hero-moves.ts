import { findEnemy } from './combat';
import type { Command, Enemy, GameState, SimEvent } from './state';
import { stopWeaponAttack } from './weapon-attacks';

/** What a hero move gets whenever it's asked about the hero doing it. */
export interface HeroMoveTurn<Settings> {
  state: GameState;
  /** The enemy the move is on, if it was started on one and that one is still standing. */
  target: Enemy | null;
  events: SimEvent[];
  /** The hero's settings for the move, from their rules' `moves`. */
  settings: Settings;
  /** What the move keeps between steps, starting empty each time it's started. */
  memory: Record<string, number>;
}

/**
 * Something the hero commits to for a while once started, such as a finishing blow: the move runs every step until
 * it says it's done, in place of the hero's walking and attacking. A game that wants one defines it in its extensions
 * and hands it over in its content's `heroMoves`, and starts it with a `move` command by that name.
 */
export interface HeroMove<Settings = never> {
  /** Whether the move starts now; if not, the hero carries on as they were. */
  begin(turn: HeroMoveTurn<Settings>): boolean;
  /** Each step while the move runs: whether it's done. */
  update(turn: HeroMoveTurn<Settings> & { dt: number }): boolean;
  /** When the move ends before it's done, as when a command cancels it or the hero falls. */
  cancelled?(turn: HeroMoveTurn<Settings>): void;
  /** What a command given while the move runs does: dropped (`ignore`, the default) or ending the move and then obeyed (`cancel`). */
  commands?: 'ignore' | 'cancel';
  /** Whether nothing can hurt the hero while the move runs. */
  unharmed?: boolean;
}

// The rules state is plain data, so the moves' code is kept here, by name, rather than in it.
const moves = new Map<string, HeroMove<unknown>>();

/** Makes a game's hero moves available, by name. */
export function useHeroMoves(named: Record<string, HeroMove<never>> | undefined): void {
  for (const [name, move] of Object.entries(named ?? {})) moves.set(name, move as HeroMove<unknown>);
}

/** The hero move with this name, if a game has made it available. */
export const heroMoveNamed = (name: string): HeroMove<unknown> | undefined => moves.get(name);

function turnOf(state: GameState, events: SimEvent[]): { move: HeroMove<unknown>; turn: HeroMoveTurn<unknown> } | null {
  const running = state.hero.move;
  const move = running ? moves.get(running.name) : undefined;
  if (!running || !move) return null;
  const target = findEnemy(state, running.targetId);
  return { move, turn: { state, target, events, settings: state.rules.hero.moves?.[running.name], memory: running.memory } };
}

/** Starts the move `name`, on the enemy `enemyId` if given, unless one is running already or it won't start. */
export function startMove(state: GameState, name: string, enemyId: number | null, events: SimEvent[]): void {
  const { hero } = state;
  const move = moves.get(name);
  if (hero.move || !move) return;
  const memory: Record<string, number> = {};
  const target = findEnemy(state, enemyId);
  if (enemyId !== null && !target) return;
  if (!move.begin({ state, target, events, settings: state.rules.hero.moves?.[name], memory })) return;
  stopWeaponAttack(state, events);
  hero.move = { name, targetId: enemyId, memory };
  hero.targetId = null;
  hero.path = null;
  hero.interact = null;
}

/**
 * Whether a command given while a move runs still reaches the hero: none do while the move drops them, and each one
 * ends a move that's cancelled by commands. True when no move is running.
 */
export function commandReachesHero(state: GameState, command: Command, events: SimEvent[]): boolean {
  const running = turnOf(state, events);
  if (!running || command.type === 'respawn') return true;
  if (running.move.commands !== 'cancel') return false;
  endMove(state, events);
  return true;
}

/** Runs the hero's move for one step, if one is running: whether one ran. */
export function updateMove(state: GameState, dt: number, events: SimEvent[]): boolean {
  const running = turnOf(state, events);
  if (!running) {
    state.hero.move = null;
    return false;
  }
  if (running.move.update({ ...running.turn, dt })) state.hero.move = null;
  return true;
}

/** Ends the hero's move before it's done, if one is running. */
export function endMove(state: GameState, events: SimEvent[]): void {
  const running = turnOf(state, events);
  state.hero.move = null;
  running?.move.cancelled?.(running.turn);
}

/** Whether the move the hero is doing keeps them from harm. */
export const heroUnharmed = (state: GameState): boolean =>
  state.hero.move !== null && moves.get(state.hero.move.name)?.unharmed === true;
