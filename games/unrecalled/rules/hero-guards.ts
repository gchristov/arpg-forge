import type { GameState, SimEvent } from './state';

/**
 * Something that takes the hero's hits before their health does, such as armour worn over them. The rules run each a
 * game hands over in its content's `heroGuards`, by name, on every hit that would hurt the hero, without knowing what
 * it is.
 */
export interface HeroGuard {
  /** Takes what it can of a hit of `damage`, reporting it its own way; what's left of the hit for the hero's health. */
  take(state: GameState, damage: number, events: SimEvent[]): number;
}

/** What's left of a hit of `damage` for the hero's health once each guard has taken what it can, in turn. */
export function guardedDamage(state: GameState, damage: number, events: SimEvent[]): number {
  let left = damage;
  for (const guard of Object.values(state.behaviours.heroGuards)) {
    if (left <= 0) break;
    left = guard.take(state, left, events);
  }
  return left;
}
