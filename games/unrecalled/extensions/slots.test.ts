import { describe, expect, it } from 'vitest';
import { damageEnemy } from '../rules/combat';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run, TEST_ENEMIES, TEST_HERO, withBehaviours } from '../rules/testing';
import { unrecalledStep } from '../step';
import { BODY_PARTS } from '../content/parts';
import { DASH, DASH_MOVE, type DashSettings } from './dash';
import { SALVAGE, salvageCommand, WRECK, type SalvageSettings } from './salvage';
import { choosePart, SLOT_SIGNALS, slotsOf, wear, wearNothing } from './slots';
import { newUnrecalledData } from './unrecalled-state';

const play = (...[state, seconds, commands]: Parameters<typeof run>) => run(state, seconds, commands, unrecalledStep);

const SALVAGE_SETTINGS: SalvageSettings = { range: 3, reach: 0.2, dash: 2.5, approachSeconds: 1, seconds: 0.6 };
const DASH_SETTINGS: DashSettings = { cost: 20, range: 4.5, distance: 3, speed: 4, reach: 0.3, seconds: 0.35 };

/**
 * A room where each machine kind's wreck always carries the part of the same name, and U-7, with the weapons and the
 * EMP the parts give, wears parts, starting bare, unless `wearsParts` is false, as outside the arena.
 */
function slotsRoom(kinds: string[], wearsParts = true): GameState {
  const state = withBehaviours(
    arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [], 1, {
      ...TEST_HERO,
      weapons: { blaster: {}, chainsaw: {} },
      skills: [{ type: 'area', id: 'emp', cost: 10, cooldown: 0.5, radius: 3, damage: [1, 1], damagePerLevel: 0, critChance: 0, critMultiplier: 1, knockback: 0 }],
      moves: { salvage: SALVAGE_SETTINGS, dash: DASH_SETTINGS },
    }),
    { heroMoves: { salvage: SALVAGE, dash: DASH }, abilities: { wreck: WRECK } },
  );
  state.rules.enemies = Object.fromEntries(
    Object.keys(BODY_PARTS).map((part) => [part, { ...TEST_ENEMIES.dummy!, abilities: { wreck: { parts: [part], chance: 1 } } }]),
  );
  const level = currentLevel(state);
  kinds.forEach((kind, i) => level.enemies.push(makeEnemy(state, kind, 7 + i * 1.5, 5.5, 1)));
  state.game = newUnrecalledData();
  if (wearsParts) wearNothing(state);
  return state;
}

/** Kills the machine at `index` and has U-7 salvage its wreck. */
function salvage(state: GameState, index: number): ReturnType<typeof play> {
  const e = currentLevel(state).enemies[index]!;
  damageEnemy(state, e, e.hp, false, 0, 0, 0, []);
  play(state, DT);
  return play(state, 2, [salvageCommand(e.id)]);
}

const signals = (events: ReturnType<typeof play>) => ofType(events, 'Signal').map((s) => s.name);

describe('body slots', () => {
  it('puts a part taken from a wreck straight on when its slot is empty, an arm part\'s weapon in hand', () => {
    const state = slotsRoom(['chainsaw']);
    expect(state.hero.weapon).toBeNull();
    const events = salvage(state, 0);
    expect(signals(events)).toContain(SLOT_SIGNALS.worn);
    expect(slotsOf(state)!.worn).toEqual({ arm: 'chainsaw' });
    expect([state.hero.weapon, state.hero.weapons]).toEqual(['chainsaw', ['chainsaw']]);
  });

  it('offers a part for a full slot, keeping what\'s worn until the player chooses', () => {
    const state = slotsRoom(['chainsaw']);
    wear(state, BODY_PARTS, 'blaster', []);
    const events = salvage(state, 0);
    expect(signals(events)).toContain(SLOT_SIGNALS.offered);
    expect(slotsOf(state)!.offered).toBe('chainsaw');
    expect(state.hero.weapon).toBe('blaster');
    play(state, 5);
    expect(slotsOf(state)!.offered).toBe('chainsaw');
  });

  it('keeps what\'s worn when the player keeps it, and the offered part is gone', () => {
    const state = slotsRoom(['chainsaw']);
    wear(state, BODY_PARTS, 'blaster', []);
    salvage(state, 0);
    const events = play(state, DT, [choosePart(false)]);
    expect(signals(events)).toEqual([SLOT_SIGNALS.left]);
    expect([slotsOf(state)!.offered, slotsOf(state)!.worn.arm, state.hero.weapon]).toEqual([null, 'blaster', 'blaster']);
  });

  it('swaps the offered part in when the player swaps', () => {
    const state = slotsRoom(['chainsaw']);
    wear(state, BODY_PARTS, 'blaster', []);
    salvage(state, 0);
    play(state, DT, [choosePart(true)]);
    expect([slotsOf(state)!.offered, slotsOf(state)!.worn.arm, state.hero.weapon]).toEqual([null, 'chainsaw', 'chainsaw']);
  });

  it('loses the offered part when the player walks away, keeping what\'s worn', () => {
    const state = slotsRoom(['chainsaw']);
    wear(state, BODY_PARTS, 'blaster', []);
    salvage(state, 0);
    const events = play(state, 1, [{ type: 'walk', x: 2.5, y: 5.5 }]);
    expect(signals(events)).toContain(SLOT_SIGNALS.left);
    expect(state.hero.x).toBeLessThan(5);
    expect([slotsOf(state)!.offered, slotsOf(state)!.worn.arm]).toEqual([null, 'blaster']);
    play(state, DT, [choosePart(true)]);
    expect(slotsOf(state)!.worn.arm).toBe('blaster');
  });

  it('puts the same part as the one worn straight on, with nothing to choose', () => {
    const state = slotsRoom(['plating']);
    wear(state, BODY_PARTS, 'plating', []);
    salvage(state, 0);
    expect([slotsOf(state)!.offered, slotsOf(state)!.worn.chest]).toEqual([null, 'plating']);
  });

  it('fills each slot from its own parts', () => {
    const state = slotsRoom(['blaster', 'emp', 'thrusters', 'plating']);
    const machines = [...currentLevel(state).enemies];
    for (const machine of machines) salvage(state, currentLevel(state).enemies.indexOf(machine));
    expect(slotsOf(state)!.worn).toEqual({ arm: 'blaster', shoulders: 'emp', back: 'thrusters', chest: 'plating' });
  });

  it('uses a skill or move a part gives only while it\'s worn, and the moves U-7 has of its own always', () => {
    const state = slotsRoom([]);
    const bare = play(state, DT, [{ type: 'useSkill', slot: 0 }, { type: 'move', name: DASH_MOVE }]);
    expect(ofType(bare, 'SkillUsed')).toEqual([]);
    expect(state.hero.resource).toBe(state.hero.maxResource);
    wear(state, BODY_PARTS, 'emp', []);
    wear(state, BODY_PARTS, 'thrusters', []);
    expect(ofType(play(state, DT, [{ type: 'useSkill', slot: 0 }]), 'SkillUsed')).toHaveLength(1);
    expect(state.hero.move).toBeNull();
    play(state, DT, [{ type: 'move', name: DASH_MOVE }]);
    expect(state.hero.move?.name).toBe(DASH_MOVE);
  });

  it('drops a swap of weapons, since the arm part worn is U-7\'s weapon', () => {
    const state = slotsRoom([]);
    wear(state, BODY_PARTS, 'blaster', []);
    state.hero.weapons = ['blaster', 'chainsaw'];
    expect(ofType(play(state, DT, [{ type: 'swapWeapon' }]), 'WeaponSwapped')).toEqual([]);
    expect(state.hero.weapon).toBe('blaster');
  });

  it('does nothing outside the arena, where U-7 wears no parts: skills and swaps work, and a choice is dropped', () => {
    const state = slotsRoom([], false);
    state.hero.weapon = 'blaster';
    state.hero.weapons = ['blaster'];
    expect(slotsOf(state)).toBeUndefined();
    expect(ofType(play(state, DT, [{ type: 'useSkill', slot: 0 }]), 'SkillUsed')).toHaveLength(1);
    play(state, DT, [choosePart(true)]);
    expect([state.hero.weapon, state.hero.weapons]).toEqual(['blaster', ['blaster']]);
    state.hero.weapons = ['blaster', 'chainsaw'];
    expect(ofType(play(state, DT, [{ type: 'swapWeapon' }]), 'WeaponSwapped')).toHaveLength(1);
  });
});
