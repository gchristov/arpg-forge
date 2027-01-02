import { chooseStandard, facesWithin, type EnemyBrain, type EnemyTurn } from '../rules/enemy-brain';
import { MOVES } from '../rules/moves/names';

/**
 * How a machine that fights from where it stands keeps its distance, as its brain's settings (`STAND_OFF_BRAIN`, named
 * `standOff` in its kind's `brain`): it walks at its foe until it's within `distance` tiles of them, centre to centre,
 * and walks on again only once they're more than `slack` further off, so it doesn't stop and start on the line; it
 * turns on the spot first while it faces more than `facing` radians away from them, a heavy machine that walks the way
 * it faces.
 */
export interface StandOffSettings {
  distance: number;
  slack: number;
  facing: number;
}

/** The brain's name in an enemy kind's `brain`. */
export const STAND_OFF = 'standOff';

/**
 * The brain of a machine that holds its ground at range: it walks at its foe, turning on the spot first if it faces
 * well away, and stands facing them once within its stand-off distance. It strikes at nothing of its own yet. Idle,
 * going home, or on the hero's side with no foe, it's the standard brain.
 */
export const STAND_OFF_BRAIN: EnemyBrain<StandOffSettings> = {
  choose(turn) {
    const any = turn as EnemyTurn<unknown>;
    const { enemy: e, foe, distance, settings } = turn;
    if (e.mode !== 'chase' || !foe) return chooseStandard(any);
    const walking = e.move.type === MOVES.walk || e.move.type === MOVES.turn;
    if (distance <= settings.distance + (walking ? 0 : settings.slack)) return MOVES.wait;
    return facesWithin(e, foe, settings.facing) ? MOVES.walk : MOVES.turn;
  },
  check: (s) => [
    ...(s.distance <= 0 ? ['needs a stand-off distance'] : []),
    ...(s.slack < 0 ? ['needs a slack of at least nothing'] : []),
    ...(s.facing <= 0 ? ['needs an angle it walks within'] : []),
  ],
};
