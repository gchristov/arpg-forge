import { dist } from '../../../engine/core/math';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { closeIn, inEngageRange, standFacing } from './hero-chase';
import { currentLevel, type Enemy, type GameState, type SimEvent } from './state';

/** What a weapon's own attack gets each time it acts. */
export interface WeaponAttackTurn<Settings> {
  state: GameState;
  /** The enemy the hero is attacking, or null when they attack with nothing near. */
  target: Enemy | null;
  dt: number;
  events: SimEvent[];
  /** The weapon's settings for its attack, from its `attack`. */
  settings: Settings;
  /** What the attack keeps between steps, emptied whenever the hero stops keeping up an attack. */
  memory: Record<string, number>;
}

/** A turn with an enemy to attack. */
export type WeaponAttackTurnOn<Settings> = WeaponAttackTurn<Settings> & { target: Enemy };

export const hasTarget = <Settings>(turn: WeaponAttackTurn<Settings>): turn is WeaponAttackTurnOn<Settings> => turn.target !== null;

/**
 * A weapon's own way of attacking, in place of the engine's swing, such as a chainsaw cutting for as long as it's held
 * against the target. It decides everything the hero does while attacking, built from the blocks below: closing in
 * (`closeInOn`), stopping to fight (`inReach`, `engage`), or swinging at nothing (`swingAtNothing` in `hero.ts`). A
 * game that wants one defines it in its extensions and hands it over in its content's `weaponAttacks`, by the name its
 * weapons use.
 */
export interface WeaponAttack<Settings = never> {
  /**
   * Each step the hero has a target, while it's in hand; and once, with no target and no time passing, when the hero
   * attacks with no enemy near and is ready to swing.
   */
  act(turn: WeaponAttackTurn<Settings>): void;
  /** When the hero stops keeping up an attack, by walking off, losing the target, falling or changing weapon, before the memory is emptied. */
  stop?(turn: Omit<WeaponAttackTurn<Settings>, 'target' | 'dt'>): void;
  /**
   * For a weapon that fires as the hero walks, rather than standing them still to fight: keeping it up on a target in
   * sight within `range` tiles of its edge while they walk on, each step. A weapon without it roots the hero.
   */
  onTheMove?: {
    range(settings: Settings): number;
    act(turn: WeaponAttackTurnOn<Settings>): void;
  };
}

/** The attack of the weapon in the hero's hand and its settings, if it has its own. */
function attackInHand(state: GameState): { attack: WeaponAttack<unknown>; settings: unknown } | null {
  const { hero } = state;
  const own = hero.weapon === null ? undefined : state.rules.hero.weapons?.[hero.weapon]?.attack;
  if (!own) return null;
  const [name, settings] = Object.entries(own)[0] ?? [];
  const attack = name === undefined ? undefined : state.behaviours.weaponAttacks[name];
  return attack ? { attack, settings } : null;
}

/** Whether the weapon in the hero's hand attacks its own way rather than swinging. */
export const attacksItsOwnWay = (state: GameState): boolean => attackInHand(state) !== null;

/**
 * Lets the weapon in hand's own attack act, on `target` or on nothing: whether it has one. Without one, the engine
 * swings.
 */
export function actWithWeapon(state: GameState, target: Enemy | null, dt: number, events: SimEvent[]): boolean {
  const own = attackInHand(state);
  if (!own) return false;
  own.attack.act({ state, target, dt, events, settings: own.settings, memory: state.hero.attackMemory });
  return true;
}

/** How far off the weapon in hand keeps up its attack as the hero walks, or null if it stands them still to fight. */
export function rangeOnTheMove(state: GameState): number | null {
  const own = attackInHand(state);
  return own?.attack.onTheMove ? own.attack.onTheMove.range(own.settings) : null;
}

/** Whether the weapon in hand keeps up its attack as the hero walks. */
export const firesOnTheMove = (state: GameState): boolean => rangeOnTheMove(state) !== null;

/**
 * Keeps up the weapon in hand's attack on `target` while the hero walks, if it fires on the move and the target is in
 * its range and in sight: whether it did. Otherwise any attack kept up stops.
 */
export function actOnTheMove(state: GameState, target: Enemy, dt: number, events: SimEvent[]): boolean {
  const { hero } = state;
  const own = attackInHand(state);
  const onTheMove = own?.attack.onTheMove;
  const inRange = onTheMove !== undefined && dist(hero.x, hero.y, target.x, target.y) <= onTheMove.range(own!.settings) + target.r &&
    hasLineOfSight(currentLevel(state).level.map, hero.x, hero.y, target.x, target.y);
  if (!inRange) {
    stopWeaponAttack(state, events);
    return false;
  }
  if (hero.engagedId !== target.id) stopWeaponAttack(state, events);
  hero.engagedId = target.id;
  onTheMove.act({ state, target, dt, events, settings: own!.settings, memory: hero.attackMemory });
  return true;
}

/** Ends the attack the hero is keeping up, if any. */
export function stopWeaponAttack(state: GameState, events: SimEvent[]): void {
  const { hero } = state;
  if (hero.engagedId === null) return;
  const own = attackInHand(state);
  own?.attack.stop?.({ state, events, settings: own.settings, memory: hero.attackMemory });
  hero.engagedId = null;
  hero.attackMemory = {};
}

/** Whether the hero is close enough to the target to stop and fight it, by the weapon's `engageRange`. */
export const inReach = (turn: WeaponAttackTurnOn<unknown>): boolean => inEngageRange(turn.state, turn.target);

/**
 * Stops keeping up any attack and closes in on the target for this step at `speedTimes` the hero's speed, such as a
 * dash.
 */
export function closeInOn(turn: WeaponAttackTurnOn<unknown>, speedTimes = 1): void {
  const { state } = turn;
  stopWeaponAttack(state, turn.events);
  closeIn(state, turn.target, state.hero.speed * speedTimes, turn.dt);
}

/**
 * The hero stops and turns to the target and keeps up the attack on it (`Hero.engagedId`), drawn channelling. An
 * attack kept up on another enemy stops first, which empties the memory: `turn.memory` is the fresh one after this.
 */
export function engage(turn: WeaponAttackTurnOn<unknown>): void {
  const { state, target } = turn;
  const { hero } = state;
  standFacing(state, target);
  if (hero.engagedId !== null && hero.engagedId !== target.id) stopWeaponAttack(state, turn.events);
  hero.engagedId = target.id;
  turn.memory = hero.attackMemory;
}
