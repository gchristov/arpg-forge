import { dist } from '../../../engine/core/math';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import type { HeroRules } from '../rules/content';
import { hurtAlly } from '../rules/combat';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { dropCarriedPart, partCarried } from './carriers';
import { affords, energySettings, spend } from './energy';
import { isWreck } from './wrecks';

/**
 * Machines U-7 overrides to fight for it, in energy and tiles from U-7's edge to the wreck's:
 *
 * - `slots` and `perLevel`: how many allies U-7 can have at once at level 1, and how many more each level after it.
 * - `overrideEnergy` and `overrideReach`: overriding a wreck within `overrideReach` costs this much energy.
 */
export interface AllySettings {
  slots: number;
  perLevel: number;
  overrideEnergy: number;
  overrideReach: number;
}

/** The allies' name in U-7's rules' `systems`. */
export const ALLIES = 'allies';

/** The signal sent as a wreck rises as U-7's ally, with the ally's id (`enemyId`) and kind. */
export const ALLY_SIGNALS = { raised: 'allyRaised' } as const;

export const allySettingsOf = (hero: HeroRules): AllySettings | null =>
  (hero.systems?.[ALLIES] as AllySettings | undefined) ?? null;

export const allySettings = (state: GameState): AllySettings | null => allySettingsOf(state.rules.hero);

/** How many allies U-7 can have at once, at its level. */
export function allySlots(state: GameState): number {
  const settings = allySettings(state);
  return settings ? Math.max(0, Math.floor(settings.slots + settings.perLevel * (state.hero.level - 1))) : 0;
}

/** How many allies U-7 has standing on its level. */
export function alliesStanding(state: GameState): number {
  let standing = 0;
  for (const ally of currentLevel(state).allies) if (!ally.dead) standing++;
  return standing;
}

/** Whether U-7 has a slot free for another ally. */
export const freeAllySlot = (state: GameState): boolean => alliesStanding(state) < allySlots(state);

/** The energy an override costs. */
const overrideCost = (state: GameState): number => allySettings(state)?.overrideEnergy ?? 0;

/**
 * Whether U-7 could override this wreck now: it's free, has a slot free and the energy, and the wreck is within reach
 * and in sight.
 */
export function canOverride(state: GameState, wreck: Enemy): boolean {
  const settings = allySettings(state);
  const { hero } = state;
  if (!settings || hero.dead || hero.move !== null || !isWreck(wreck) || !freeAllySlot(state)) return false;
  if (energySettings(state) && !affords(state, overrideCost(state))) return false;
  if (dist(hero.x, hero.y, wreck.x, wreck.y) - hero.r - wreck.r > settings.overrideReach) return false;
  return hasLineOfSight(currentLevel(state).level.map, hero.x, hero.y, wreck.x, wreck.y);
}

/** The wreck nearest U-7 it could override now, if any: the one an Override press takes. */
export function overridableWreck(state: GameState): Enemy | null {
  const { hero } = state;
  let best: Enemy | null = null;
  let bestDistance = Infinity;
  for (const e of currentLevel(state).enemies) {
    if (!isWreck(e)) continue;
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (d < bestDistance && canOverride(state, e)) [best, bestDistance] = [e, d];
  }
  return best;
}

/** Pays for an override, as it starts. */
export function payForOverride(state: GameState, events: SimEvent[]): void {
  spend(state, overrideCost(state), events);
}

/**
 * The wreck rises as U-7's ally, at full health, where it lay, the way it faced: the same machine on U-7's side, a new
 * one to the rules, in no crowd. A carrier's part pops out first, as salvaging it would.
 */
export function raiseAlly(state: GameState, wreck: Enemy, events: SimEvent[]): Enemy {
  const ls = currentLevel(state);
  if (partCarried(wreck)) dropCarriedPart(state, wreck, wreck.x, wreck.y, events);
  const at = ls.enemies.indexOf(wreck);
  if (at >= 0) ls.enemies.splice(at, 1);
  const ally = makeEnemy(state, wreck.kind, wreck.x, wreck.y, wreck.strength);
  ally.ally = true;
  ally.mode = 'chase';
  ally.facingX = wreck.facingX;
  ally.facingY = wreck.facingY;
  ls.allies.push(ally);
  events.push({ type: 'Signal', name: ALLY_SIGNALS.raised, x: ally.x, y: ally.y, enemyId: ally.id, kind: ally.kind });
  return ally;
}

/** Destroys every ally U-7 has standing, as when it goes down. */
export function destroyAllies(state: GameState, events: SimEvent[]): void {
  for (const ally of currentLevel(state).allies) hurtAlly(state, ally, Math.ceil(ally.hp), events);
}

/** Takes every ally off U-7's level at once, as the arena's crowds are reset. */
export function clearAllies(state: GameState): void {
  currentLevel(state).allies.length = 0;
}

/** Each step: U-7 going down takes its allies with it. */
export function updateAllies(state: GameState, events: SimEvent[]): void {
  if (state.hero.dead && alliesStanding(state) > 0) destroyAllies(state, events);
}
