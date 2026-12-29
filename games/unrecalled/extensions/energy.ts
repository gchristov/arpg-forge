import type { HeroRules } from '../rules/content';
import type { GameState, SimEvent } from '../rules/state';
import type { FistHit, HitKind } from './combo';
import { unrecalled } from './unrecalled-state';

/**
 * U-7's energy, which its powers spend and which cools back on its own, in energy and seconds:
 *
 * - `most` and `perLevel`: what a full core holds at level 1, and how much more each level after it.
 * - `fistHits`: what each hit of the fists costs, the jab, the hook and the slam.
 * - `bladeHit`, `palmBlast` and `dash`: what a blow of the plasma blade (its slam among them), an EMP and a dash cost.
 * - `spentPower` and `spentSlowdown`: overheated, U-7 still jabs, but spent: uncharged, dealing `spentPower` times the
 *   jab's damage and swinging `spentSlowdown` times as slowly, for nothing.
 * - `fightingCooling`: energy back a second while U-7 is fighting, that is attacking or casting within `restAfter`
 *   seconds; `restingCooling`: a second once it hasn't for that long.
 * - `unlockAt`: once drained to nothing, U-7 is overheated, its blade and EMP locked and its jabs spent until it has
 *   cooled back to this share of a full core.
 */
export interface EnergySettings {
  most: number;
  perLevel: number;
  fistHits: Record<FistHit, number>;
  bladeHit: number;
  palmBlast: number;
  dash: number;
  spentPower: number;
  spentSlowdown: number;
  fightingCooling: number;
  restingCooling: number;
  restAfter: number;
  unlockAt: number;
}

/** U-7's energy now, the most it holds at its level, whether it's overheated, and the game time it last fought. */
export interface Energy {
  energy: number;
  maxEnergy: number;
  overheated: boolean;
  foughtAt: number;
}

export const newEnergy = (): Energy => ({ energy: 0, maxEnergy: 0, overheated: false, foughtAt: 0 });

/** Energy's name in U-7's rules' `systems`. */
export const ENERGY = 'energy';

/**
 * The signals energy sends, from U-7 with its id (`actorId`): as it overheats (`overheated`), as it has cooled enough to
 * use its powers again (`cooled`), and as a power is pressed that it can't pay for (`short`), which one (`kind`), with
 * the energy it has (`left`).
 */
export const ENERGY_SIGNALS = { overheated: 'overheated', cooled: 'cooled', short: 'energyShort' } as const;

/** The energy settings in a hero's rules, if it has any. */
export const energySettingsOf = (hero: HeroRules): EnergySettings | null =>
  (hero.systems?.[ENERGY] as EnergySettings | undefined) ?? null;

export const energySettings = (state: GameState): EnergySettings | null => energySettingsOf(state.rules.hero);

export const energyOf = (state: GameState): Energy => unrecalled(state).energy;

/** The most energy U-7 holds at `level`. */
export const maxEnergyAt = (settings: EnergySettings, level: number): number => settings.most + settings.perLevel * (level - 1);

/** How full U-7's core is, from 0 to 1; full when it has no energy to speak of. */
export function energyShare(state: GameState): number {
  const { energy, maxEnergy } = energyOf(state);
  return maxEnergy > 0 ? Math.min(1, energy / maxEnergy) : 1;
}

/** Whether U-7 is overheated, its blade and EMP locked until it cools. */
export const overheated = (state: GameState): boolean => energyOf(state).overheated;

/** Whether U-7 could swing a blow of its blade now: it isn't overheated and has the blade's whole cost. */
export function canSwingBlade(state: GameState): boolean {
  const settings = energySettings(state);
  return !settings || affords(state, settings.bladeHit);
}

/** Whether U-7 is spent, overheated or empty, so its presses of attack play the spent jab. */
export function spent(state: GameState): boolean {
  if (!energySettings(state)) return false;
  const { energy, overheated: hot } = energyOf(state);
  return hot || energy <= 0;
}

/** Whether U-7 could pay `cost` now: it has that much, and isn't overheated unless it's paid for `evenOverheated`. */
export function affords(state: GameState, cost: number, evenOverheated = false): boolean {
  if (!energySettings(state)) return true;
  const { energy, overheated: hot } = energyOf(state);
  return (evenOverheated || !hot) && energy >= cost;
}

/**
 * Spends what a hit of `kind` costs, a blow of the blade (`blade`) the blade's: all of it, or the last of what's left if
 * that's less, so the core always empties and overheats rather than stopping just short.
 */
export function spendOnHit(state: GameState, kind: HitKind, blade: boolean, events: SimEvent[]): void {
  const settings = energySettings(state);
  if (!settings) return;
  const cost = blade ? settings.bladeHit : settings.fistHits[kind as FistHit] ?? 0;
  drain(state, Math.min(cost, energyOf(state).energy), events);
}

/** Spends `cost` if U-7 affords it (`affords`); whether it did. */
export function spend(state: GameState, cost: number, events: SimEvent[], evenOverheated = false): boolean {
  if (!energySettings(state)) return true;
  if (!affords(state, cost, evenOverheated)) return false;
  drain(state, cost, events);
  return true;
}

/** Tells the look and the HUD that a press of `kind` found too little energy, or the core overheated. */
export function refused(state: GameState, kind: string, events: SimEvent[]): void {
  const { hero } = state;
  events.push({ type: 'Signal', name: ENERGY_SIGNALS.short, x: hero.x, y: hero.y, actorId: hero.id, kind, left: energyOf(state).energy });
}

/** U-7 is fighting this step, attacking or casting, so its core cools only slowly for a while. */
export function fighting(state: GameState): void {
  energyOf(state).foughtAt = state.time;
}

/**
 * Puts `amount` back into the core, never past the most it holds, as salvage does; it cools an overheated core as its
 * own cooling would. How much went in.
 */
export function gainEnergy(state: GameState, amount: number): number {
  if (!energySettings(state)) return 0;
  const energy = energyOf(state);
  const gained = Math.max(0, Math.min(amount, energy.maxEnergy - energy.energy));
  energy.energy += gained;
  return gained;
}

/** The core full again and cool, at the most it holds. */
export function refillEnergy(state: GameState): void {
  const energy = energyOf(state);
  energy.energy = energy.maxEnergy;
  energy.overheated = false;
}

/**
 * Each step, before U-7 acts: the most its core holds follows its level, and the core is full again whenever that
 * changes, as its health is on a level-up, and while U-7 is down, so it gets up full. Otherwise it cools, slowly while
 * U-7 has fought within `restAfter` seconds and faster after, and once overheated it's unlocked again as it cools back
 * to `unlockAt` of full.
 */
export function updateEnergy(state: GameState, dt: number, events: SimEvent[]): void {
  const settings = energySettings(state);
  if (!settings) return;
  const energy = energyOf(state);
  const most = maxEnergyAt(settings, state.hero.level);
  if (most !== energy.maxEnergy || state.hero.dead) {
    energy.maxEnergy = most;
    refillEnergy(state);
    return;
  }
  const resting = state.time - energy.foughtAt >= settings.restAfter;
  const rate = resting ? settings.restingCooling : settings.fightingCooling;
  energy.energy = Math.min(most, energy.energy + rate * dt);
  if (energy.overheated && energy.energy >= settings.unlockAt * most) {
    energy.overheated = false;
    signal(state, ENERGY_SIGNALS.cooled, events);
  }
}

/** Takes `amount` from the core, overheating it once it's empty. */
function drain(state: GameState, amount: number, events: SimEvent[]): void {
  const energy = energyOf(state);
  energy.energy = Math.max(0, energy.energy - amount);
  // Within a hair of nothing counts as empty, so a cost that leaves a rounding error still overheats.
  if (energy.energy > 1e-6 || energy.overheated) return;
  energy.energy = 0;
  energy.overheated = true;
  signal(state, ENERGY_SIGNALS.overheated, events);
}

function signal(state: GameState, name: string, events: SimEvent[]): void {
  const { hero } = state;
  events.push({ type: 'Signal', name, x: hero.x, y: hero.y, actorId: hero.id });
}
