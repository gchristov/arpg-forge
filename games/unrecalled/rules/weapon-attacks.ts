import { closeIn } from './hero-chase';
import type { Enemy, GameState, SimEvent } from './state';

/** What the hero's own attack gets each time it acts. */
export interface WeaponAttackTurn<Settings> {
  state: GameState;
  /** The enemy the hero is attacking, or null when they attack with nothing near. */
  target: Enemy | null;
  dt: number;
  events: SimEvent[];
  /** The attack's settings, from the hero's melee `attack`. */
  settings: Settings;
}

/** A turn with an enemy to attack. */
export type WeaponAttackTurnOn<Settings> = WeaponAttackTurn<Settings> & { target: Enemy };

export const hasTarget = <Settings>(turn: WeaponAttackTurn<Settings>): turn is WeaponAttackTurnOn<Settings> => turn.target !== null;

/**
 * The hero's own way of attacking, in place of the rules' swing, such as a combo of blows. It decides everything the
 * hero does while attacking, closing in (`closeInOn`) and striking as it sees fit. A game that wants one defines it in
 * its extensions, hands it over in its content's `weaponAttacks` and names it in the hero's melee `attack`.
 */
export interface WeaponAttack<Settings = never> {
  /**
   * Each step the hero has a target; and once, with no target and no time passing, when the hero attacks with no
   * enemy near and is ready to swing.
   */
  act(turn: WeaponAttackTurn<Settings>): void;
}

/** The hero's own attack and its settings, if it has one. */
function ownAttack(state: GameState): { attack: WeaponAttack<unknown>; settings: unknown } | null {
  const own = state.rules.hero.melee.attack;
  if (!own) return null;
  const [name, settings] = Object.entries(own)[0] ?? [];
  const attack = name === undefined ? undefined : state.behaviours.weaponAttacks[name];
  return attack ? { attack, settings } : null;
}

/** Lets the hero's own attack act, on `target` or on nothing: whether it has one. Without one, the rules swing. */
export function actWithWeapon(state: GameState, target: Enemy | null, dt: number, events: SimEvent[]): boolean {
  const own = ownAttack(state);
  if (!own) return false;
  own.attack.act({ state, target, dt, events, settings: own.settings });
  return true;
}

/** Closes in on the target for this step at `speedTimes` the hero's speed, such as a rush. */
export function closeInOn(turn: WeaponAttackTurnOn<unknown>, speedTimes = 1): void {
  const { state } = turn;
  closeIn(state, turn.target, state.hero.speed * speedTimes, turn.dt);
}
