import type { HeroGuard } from '../rules/hero-guards';
import type { GameState, SimEvent } from '../rules/state';
import type { Parts, Slot } from './parts';
import { unrecalled } from './unrecalled-state';

/**
 * The signals plating sends, each where U-7 is, for its look, banners and sounds: a hit worn by it, with what's left
 * of it (`left`); a hit breaking it; put on, whole; and made whole again by another picked up.
 */
export const PLATING_SIGNALS = {
  hit: 'platingHit', broken: 'platingBroken', worn: 'platingWorn', restored: 'platingRestored',
} as const;

/** The slot plating is worn in. */
const CHEST: Slot = 'chest';

const partsOf = (state: GameState): Parts => unrecalled(state).parts;

/** Whether U-7 wears plating now. */
export const wearsPlating = (state: GameState): boolean => partsOf(state).worn[CHEST] === 'plating';

/** What's left of the plating U-7 wears; 0 while it wears none. */
export const platingLeft = (state: GameState): number => (wearsPlating(state) ? partsOf(state).plating : 0);

/** Plating goes on whole, holding `holds`, sending `platingWorn`. */
export function putPlatingOn(state: GameState, holds: number, events: SimEvent[]): void {
  const parts = partsOf(state);
  parts.worn[CHEST] = 'plating';
  parts.plating = holds;
  signal(state, PLATING_SIGNALS.worn, events);
}

/** Whether plating picked up would make what U-7 wears whole again: it wears plating that has taken hits. */
export const platingWanted = (state: GameState, holds: number): boolean => wearsPlating(state) && partsOf(state).plating < holds;

/** The plating U-7 wears is made whole again, holding `holds`, sending `platingRestored`. */
export function restorePlating(state: GameState, holds: number, events: SimEvent[]): void {
  partsOf(state).plating = holds;
  signal(state, PLATING_SIGNALS.restored, events);
}

/** The plating U-7 wears breaks and is gone, sending `platingBroken`; nothing while it wears none. */
export function breakPlating(state: GameState, events: SimEvent[]): void {
  if (!wearsPlating(state)) return;
  takePlatingOff(state);
  signal(state, PLATING_SIGNALS.broken, events);
}

/** Takes off any plating U-7 wears, without a sound or a look, such as when it goes down. */
export function takePlatingOff(state: GameState): void {
  const parts = partsOf(state);
  if (parts.worn[CHEST] === 'plating') delete parts.worn[CHEST];
  parts.plating = 0;
}

/**
 * Plating takes U-7's hits before its health: all of a hit it has room for, sending `platingHit` with what's left of
 * it, and a hit of all that's left or more breaks it, the rest of the hit going on to health. It never mends on its
 * own.
 */
export const PLATING: HeroGuard = {
  take(state, damage, events) {
    if (!wearsPlating(state)) return damage;
    const parts = partsOf(state);
    if (damage < parts.plating) {
      parts.plating -= damage;
      signal(state, PLATING_SIGNALS.hit, events, parts.plating);
      return 0;
    }
    const rest = damage - parts.plating;
    breakPlating(state, events);
    return rest;
  },
};

function signal(state: GameState, name: string, events: SimEvent[], left?: number): void {
  const { hero } = state;
  events.push({ type: 'Signal', name, x: hero.x, y: hero.y, actorId: hero.id, kind: 'plating', ...(left === undefined ? {} : { left }) });
}
