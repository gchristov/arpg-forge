import { currentLevel, type Command, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, OPEN_ROOM, TEST_ENEMIES, TEST_HERO, withBehaviours } from '../rules/testing';
import { PART_RULES, unrecalledStep } from '../step';
import { BASIC, BASIC_ATTACK, type BasicAttackSettings } from './basic-attack';
import { CARRIER } from './carrier-ability';
import type { ComboSettings, HitSettings } from './combo';
import { DASH, type DashSettings } from './dash';
import { LINK, type LinkSettings } from './link';
import type { PalmBlastSettings } from './palm-blast';
import { ENERGY, type EnergySettings } from './energy';
import { newUnrecalledData, unrecalled } from './unrecalled-state';
import { PART_SLOTS, type PartId } from './parts';
import { PLATING } from './plating';
import { WRECKS, type WreckSettings } from './wrecks';
import { ALLIES, type AllySettings } from './allies';

const FIST: HitSettings = {
  swingSeconds: 0.3, windUp: 0.1, rooted: 0.1, reach: 0.4, arc: 120, power: 1, knockback: 0, stepIn: 0, recoil: 0,
};
const COMBO: ComboSettings = {
  resetAfter: 0.8, timeScale: 1, bladeReach: 1, bladePower: 1, finisherPower: 1,
  hits: { hook: FIST, slashA: { ...FIST, blade: true }, sweepB: { ...FIST, blade: true }, slam: { ...FIST, radius: 1.5 } },
};
const LINK_SETTINGS: LinkSettings = {
  brokenBelow: 0.25, range: 3, reach: 0.15, rushSpeed: 15, driveFrom: 0.9, rushSeconds: 0.5,
  windUpSeconds: 0.15, lungeSeconds: 0.25, drive: 2.5, seconds: 0.4, heal: 6, fling: 0.9,
};
export const DASH_SETTINGS: DashSettings = { distance: 3, speed: 15, unharmed: 0.25, cooldown: 0.6 };
export const PALM_BLAST_SETTINGS: PalmBlastSettings = {
  range: 8, cone: 120, windUp: 0.41, followThrough: 0.15, near: 1.5, speed: 10, ahead: 5, radius: 2.5,
  stun: 1, power: 2,
};

export const PRESS: Command = { type: 'attackNearest' };

/**
 * Energy in round numbers: 100 at level 1 and 20 more a level, the jab 2, the hook 4 and the slam 6, a blade hit 10,
 * the EMP 60 and a dash 5, the spent jab at half the jab's damage and twice as slow, cooling 2 a second while fighting
 * and 20 at rest after a second, unlocked again at a third.
 */
export const ENERGY_SETTINGS: EnergySettings = {
  most: 100, perLevel: 20, fistHits: { punch: 2, hook: 4, slam: 6 }, bladeHit: 10, palmBlast: 60, dash: 5,
  spentPower: 0.5, spentSlowdown: 2, fightingCooling: 2, restingCooling: 20, restAfter: 1, unlockAt: 1 / 3,
};

/**
 * U-7 bare-handed at (5.5, 5.5) facing east, wearing nothing, with the combo, Link, the dash its thrusters give and the
 * palm blast's EMP, among machines that keep still: brutes and the lord always carry a part, dummies never. Its damage
 * is always 10. The room is open, unless `rows` say otherwise.
 */
export function partsArena(enemies: Array<{ kind: string; x: number; y: number }>, rows = OPEN_ROOM): GameState {
  const state = withBehaviours(
    arena(rows, { x: 5.5, y: 5.5 }, enemies, 1, {
      ...TEST_HERO,
      damage: [10, 10],
      melee: {
        ...TEST_HERO.melee, critChance: 0,
        attack: { [BASIC_ATTACK]: { ...FIST, aim: { cone: 120, range: 2.5 }, combo: structuredClone(COMBO) } satisfies BasicAttackSettings },
      },
      moves: { link: { ...LINK_SETTINGS }, dash: { ...DASH_SETTINGS } },
      parts: { palmBlast: { ...PALM_BLAST_SETTINGS } },
    }),
    {
      weaponAttacks: { [BASIC_ATTACK]: BASIC }, heroMoves: { link: LINK, dash: DASH }, abilities: { carrier: CARRIER },
      heroGuards: { plating: PLATING },
    },
  );
  const carrier = (chance: number) => ({ carrier: { chance } });
  state.rules.enemies = {
    ...TEST_ENEMIES,
    brute: { ...TEST_ENEMIES.brute!, speed: 0, abilities: carrier(1) },
    dummy: { ...TEST_ENEMIES.dummy!, abilities: carrier(0) },
    lord: { ...TEST_ENEMIES.lord!, speed: 0, abilities: carrier(1) },
  };
  state.game = newUnrecalledData();
  return state;
}

/** Gives U-7 energy (`ENERGY_SETTINGS`, or `changes` to them), which its powers then cost; full once a step is played. */
export function withEnergy(state: GameState, changes: Partial<EnergySettings> = {}): GameState {
  state.rules.hero.systems = { [ENERGY]: { ...structuredClone(ENERGY_SETTINGS), ...changes } };
  return state;
}

/**
 * Wrecks in round numbers: a machine that dies lies 9 s, walking over salvages one that has lain half a second, and
 * salvaging gives back 15 energy, from within 0.6 tiles.
 */
export const WRECK_SETTINGS: WreckSettings = { seconds: 9, settleSeconds: 0.5, salvageEnergy: 15, salvageReach: 0.6 };

/** Has the machines that die leave wrecks (`WRECK_SETTINGS`, or `changes` to them), with U-7's energy to salvage into. */
export function withWrecks(state: GameState, changes: Partial<WreckSettings> = {}): GameState {
  withEnergy(state);
  state.rules.hero.systems![WRECKS] = { ...WRECK_SETTINGS, ...changes };
  return state;
}

/** One ally at a time, an override costing 35 energy from within 3 tiles. */
export const ALLY_SETTINGS: AllySettings = { slots: 1, perLevel: 0, overrideEnergy: 35, overrideReach: 3 };

/** Has wrecks (`withWrecks`) and lets U-7 override them as allies (`ALLY_SETTINGS`, or `changes` to them). */
export function withAllies(state: GameState, changes: Partial<AllySettings> = {}): GameState {
  withWrecks(state);
  state.rules.hero.systems![ALLIES] = { ...ALLY_SETTINGS, ...changes };
  return state;
}

/** Puts `parts` on U-7 at once, as if picked up; plating whole. */
export function wearing(state: GameState, ...ids: PartId[]): GameState {
  const parts = unrecalled(state).parts;
  for (const id of ids) parts.worn[PART_SLOTS[id]] = id;
  if (ids.includes('plating')) parts.plating = PART_RULES.plating;
  return state;
}

/** Plays Unrecalled's own step for a while, sending `commands` on the first step. */
export function play(state: GameState, seconds: number, commands: Command[] = []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    events.push(...unrecalledStep(state, { commands: i === 0 ? commands : [], held: null, steer: null }, DT));
  }
  return events;
}

/** Brings the machine at `index` down to a fifth of its health: broken. */
export function breakDown(state: GameState, index: number) {
  const e = currentLevel(state).enemies[index]!;
  e.hp = e.maxHp * 0.2;
  return e;
}

export const signalNames = (events: SimEvent[]): string[] => events.flatMap((e) => (e.type === 'Signal' ? [e.name] : []));
