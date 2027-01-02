import { moveBody } from '../../../engine/world/collision';
import { startMove, type HeroMove } from './hero-moves';
import { currentLevel, type GameState, type SimEvent } from './state';

/**
 * The hero knocked back by a heavy hit, such as a charge: it slides `distance` tiles along the way it was hit over
 * `seconds`, quickest at first, stopped by walls, and can't walk or attack until it's over.
 */
export interface ShoveSettings {
  seconds: number;
}

/** The move's name, as the hero's rules and the content's `heroMoves` call it. */
export const SHOVE_MOVE = 'shoved';

/** What the move keeps in its memory: the way it slides, how far, and the seconds it has slid. */
const MEMORY = { dirX: 'dirX', dirY: 'dirY', distance: 'distance', seconds: 'seconds' } as const;

export const SHOVE: HeroMove<ShoveSettings> = {
  begin: ({ state }) => !state.hero.dead,
  update({ state, memory, settings, dt }) {
    const { hero } = state;
    const was = Math.min(1, memory[MEMORY.seconds]! / settings.seconds);
    memory[MEMORY.seconds]! += dt;
    const now = Math.min(1, memory[MEMORY.seconds]! / settings.seconds);
    // Eased out, so it's thrown hard and skids to a stop.
    const along = (eased(now) - eased(was)) * memory[MEMORY.distance]!;
    moveBody(currentLevel(state).level.map, hero, memory[MEMORY.dirX]! * along, memory[MEMORY.dirY]! * along);
    hero.moving = false;
    return now >= 1;
  },
};

const eased = (t: number): number => 1 - (1 - t) * (1 - t);

/**
 * Knocks the hero `distance` tiles along (`dirX`, `dirY`), a unit vector, as a move of its own (`SHOVE`), unless it's
 * already in one, such as a dash, or the game has no such move.
 */
export function shoveHero(state: GameState, dirX: number, dirY: number, distance: number, events: SimEvent[]): void {
  if (distance <= 0) return;
  startMove(state, SHOVE_MOVE, null, events);
  const move = state.hero.move;
  if (move?.name !== SHOVE_MOVE || move.memory[MEMORY.seconds] !== undefined) return;
  Object.assign(move.memory, { [MEMORY.dirX]: dirX, [MEMORY.dirY]: dirY, [MEMORY.distance]: distance, [MEMORY.seconds]: 0 });
}
