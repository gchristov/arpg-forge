import type { HeroRules } from '../rules/content';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { dropCarriedPart, partCarried } from './carriers';
import { gainEnergy } from './energy';

/**
 * What a machine leaves when it dies, and what U-7 takes from it, in seconds and energy:
 *
 * - `seconds`: a wreck lies where the machine fell this long, to Link onto, then crumbles away.
 * - `salvageEnergy`: as a machine dies, U-7 salvages it at once, wherever U-7 is and whoever brought it down: its core
 *   gains this much, never past full, and a carrier's part pops out where it fell.
 * - `partThrow`: the part flies this many tiles from where the machine fell, away from U-7, so it lands out of U-7's
 *   reach and U-7 walks over to take it rather than wearing it at once from where it fought.
 */
export interface WreckSettings {
  seconds: number;
  salvageEnergy: number;
  partThrow: number;
}

/** The wrecks' name in U-7's rules' `systems`. */
export const WRECKS = 'wrecks';

/**
 * The signals wrecks send, with the wreck's id (`enemyId`) and kind: as a machine dies and U-7 salvages it
 * (`salvaged`), with the energy it gave (`amount`), and as a wreck crumbles away (`crumbled`).
 */
export const WRECK_SIGNALS = { salvaged: 'wreckSalvaged', crumbled: 'wreckCrumbled' } as const;

/** What a fallen machine keeps in its memory about its wreck: 1 while it lies to Link onto, 0 once crumbled. */
const WRECK = 'wreck';

export const wreckSettingsOf = (hero: HeroRules): WreckSettings | null =>
  (hero.systems?.[WRECKS] as WreckSettings | undefined) ?? null;

export const wreckSettings = (state: GameState): WreckSettings | null => wreckSettingsOf(state.rules.hero);

/** Whether a machine lies as a wreck, to Link onto. */
export const isWreck = (e: Enemy): boolean => e.dead && e.memory[WRECK] === 1;

/** Takes a wreck off the floor: it fades away from now. */
function useWreck(e: Enemy): void {
  e.memory[WRECK] = 0;
  e.remainsFor = Math.min(e.remainsFor, e.deadFor);
}

/** The wreck U-7 is Linking with, which doesn't crumble while it does. */
const linkedWreck = (state: GameState): number | null => state.hero.move?.targetId ?? null;

/**
 * U-7 salvages a machine as it dies: its core gains the settings' `salvageEnergy`, never past full, and a carrier's part
 * pops out where it fell.
 */
function salvage(state: GameState, settings: WreckSettings, machine: Enemy, events: SimEvent[]): void {
  const gained = gainEnergy(state, settings.salvageEnergy);
  if (partCarried(machine)) {
    const { hero } = state;
    const away = Math.hypot(machine.x - hero.x, machine.y - hero.y) || 1;
    const x = machine.x + ((machine.x - hero.x) / away) * settings.partThrow;
    const y = machine.y + ((machine.y - hero.y) / away) * settings.partThrow;
    dropCarriedPart(state, machine, x, y, events);
  }
  events.push({
    type: 'Signal', name: WRECK_SIGNALS.salvaged, x: machine.x, y: machine.y, enemyId: machine.id, kind: machine.kind,
    actorId: state.hero.id, amount: gained,
  });
}

/**
 * Each step, once the machines have acted: every machine fallen since is salvaged and lies as a wreck for the settings'
 * `seconds`, and one whose time is up crumbles away. The wreck U-7 Links with waits for it.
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
      salvage(state, settings, e, events);
    }
    if (!isWreck(e)) continue;
    if (e.id === linked) e.remainsFor = Math.max(e.remainsFor, e.deadFor);
    else if (e.deadFor >= e.remainsFor) {
      useWreck(e);
      events.push({ type: 'Signal', name: WRECK_SIGNALS.crumbled, x: e.x, y: e.y, enemyId: e.id, kind: e.kind });
    }
  }
}
