import { dist } from '../../../engine/core/math';
import type { HeroRules } from '../rules/content';
import { currentLevel, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { basicAttackSettings, softLock } from './basic-attack';
import { dropCarriedPart, partCarried } from './carriers';
import { gainEnergy } from './energy';
import { unrecalled } from './unrecalled-state';

/**
 * What a machine leaves when it dies, and what U-7 takes from it, in seconds and tiles from U-7's edge to the wreck's:
 *
 * - `seconds`: a wreck lies where the machine fell this long, then crumbles away.
 * - `settleSeconds`: walking over salvages a wreck only once it has lain this long, so one falling at U-7's fist isn't
 *   taken the moment it drops.
 * - `salvageEnergy` and `salvageReach`: salvaging a wreck gives back this much energy, never past a full core, and pops
 *   out the part a carrier held; a press of attack salvages one within `salvageReach`, while walking over takes only one
 *   U-7 steps onto, its middle over the wreck, so walking off from one it stands beside leaves it.
 */
export interface WreckSettings {
  seconds: number;
  settleSeconds: number;
  salvageEnergy: number;
  salvageReach: number;
}

/** The wrecks' name in U-7's rules' `systems`. */
export const WRECKS = 'wrecks';

/** How U-7 salvages: by walking over a wreck, or by a press of attack with no machine to aim at. */
export type SalvageMode = Extract<Command, { type: 'salvageMode' }>['mode'];

/**
 * The signals wrecks send, with the wreck's id (`enemyId`) and kind: as U-7 salvages one (`salvaged`), with the energy
 * it gave (`amount`), and as one crumbles away untouched (`crumbled`).
 */
export const WRECK_SIGNALS = { salvaged: 'wreckSalvaged', crumbled: 'wreckCrumbled' } as const;

/** What a fallen machine keeps in its memory about its wreck: 1 while it lies to be used, 0 once used or crumbled. */
const WRECK = 'wreck';

export const wreckSettingsOf = (hero: HeroRules): WreckSettings | null =>
  (hero.systems?.[WRECKS] as WreckSettings | undefined) ?? null;

export const wreckSettings = (state: GameState): WreckSettings | null => wreckSettingsOf(state.rules.hero);

/** Whether a machine lies as a wreck, to salvage or override. */
export const isWreck = (e: Enemy): boolean => e.dead && e.memory[WRECK] === 1;

/** How much of its time a wreck has left, from 1 as it falls to 0 as it crumbles. */
export const wreckLeft = (e: Enemy): number => (e.remainsFor > 0 ? Math.max(0, 1 - e.deadFor / e.remainsFor) : 0);

/** Takes a wreck off the floor as used: it fades away from now. */
export function useWreck(e: Enemy): void {
  e.memory[WRECK] = 0;
  e.remainsFor = Math.min(e.remainsFor, e.deadFor);
}

/** The wreck nearest U-7 whose edge is within `reach` of U-7's, of those `only` allows. */
export function nearestWreck(state: GameState, reach: number, only: (e: Enemy) => boolean = () => true): Enemy | null {
  const { hero } = state;
  let best: Enemy | null = null;
  let bestGap = Infinity;
  for (const e of currentLevel(state).enemies) {
    if (!isWreck(e) || !only(e)) continue;
    const gap = dist(hero.x, hero.y, e.x, e.y) - hero.r - e.r;
    if (gap <= reach && gap < bestGap) [best, bestGap] = [e, gap];
  }
  return best;
}

/** A wreck U-7 has stepped onto, its middle over the wreck's, of those `only` allows. */
function wreckUnderfoot(state: GameState, only: (e: Enemy) => boolean): Enemy | null {
  const { hero } = state;
  for (const e of currentLevel(state).enemies) {
    if (isWreck(e) && only(e) && dist(hero.x, hero.y, e.x, e.y) <= e.r) return e;
  }
  return null;
}

/** The wreck U-7 is Linking with, which nothing else takes while it does. */
const linkedWreck = (state: GameState): number | null => state.hero.move?.targetId ?? null;

/**
 * U-7 salvages a wreck: its core gains the settings' `salvageEnergy`, never past full, a carrier's part pops out where
 * it lies, and the wreck is used up.
 */
export function salvage(state: GameState, wreck: Enemy, events: SimEvent[]): void {
  const settings = wreckSettings(state);
  if (!settings || !isWreck(wreck)) return;
  const gained = gainEnergy(state, settings.salvageEnergy);
  if (partCarried(wreck)) dropCarriedPart(state, wreck, wreck.x, wreck.y, events);
  useWreck(wreck);
  events.push({
    type: 'Signal', name: WRECK_SIGNALS.salvaged, x: wreck.x, y: wreck.y, enemyId: wreck.id, kind: wreck.kind,
    actorId: state.hero.id, amount: gained,
  });
}

/** The way U-7 salvages now. */
export const salvageMode = (state: GameState): SalvageMode => unrecalled(state).salvage;

export function setSalvageMode(state: GameState, mode: SalvageMode): void {
  unrecalled(state).salvage = mode;
}

/**
 * A press of attack while U-7 salvages by pressing: with no standing machine for the press to aim at and a wreck within
 * reach, U-7 salvages the nearest wreck instead of swinging. Whether it did.
 */
export function salvageOnPress(state: GameState, events: SimEvent[]): boolean {
  const settings = wreckSettings(state);
  const { hero } = state;
  if (!settings || salvageMode(state) !== 'pressAttack' || hero.dead || hero.move !== null) return false;
  const aim = basicAttackSettings(state)?.aim;
  if (aim && softLock(state, { x: hero.facingX, y: hero.facingY }, aim.range, 360)) return false;
  const wreck = nearestWreck(state, settings.salvageReach, (e) => e.id !== linkedWreck(state));
  if (!wreck) return false;
  salvage(state, wreck, events);
  return true;
}

/**
 * Each step, once the machines have acted: every machine fallen since lies as a wreck for the settings' `seconds`; one
 * whose time is up crumbles away; and while U-7 salvages by walking over them, it salvages every wreck it steps onto
 * that has lain `settleSeconds`. The wreck U-7 Links with waits for it.
 */
export function updateWrecks(state: GameState, events: SimEvent[]): void {
  const settings = wreckSettings(state);
  if (!settings) return;
  const linked = linkedWreck(state);
  for (const e of currentLevel(state).enemies) {
    if (!e.dead) continue;
    if (e.memory[WRECK] === undefined) {
      e.memory[WRECK] = 1;
      e.remainsFor = settings.seconds;
    }
    if (!isWreck(e)) continue;
    if (e.id === linked) e.remainsFor = Math.max(e.remainsFor, e.deadFor);
    else if (e.deadFor >= e.remainsFor) {
      useWreck(e);
      events.push({ type: 'Signal', name: WRECK_SIGNALS.crumbled, x: e.x, y: e.y, enemyId: e.id, kind: e.kind });
    }
  }
  const { hero } = state;
  if (salvageMode(state) !== 'walkOver' || hero.dead || !hero.moving) return;
  for (;;) {
    const wreck = wreckUnderfoot(state, (e) => e.id !== linked && e.deadFor >= settings.settleSeconds);
    if (!wreck) return;
    salvage(state, wreck, events);
  }
}
