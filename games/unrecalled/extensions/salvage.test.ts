import { describe, expect, it } from 'vitest';
import { damageEnemy, hurtHero } from '../rules/combat';
import { currentLevel, type GameState } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run, TEST_ENEMIES, TEST_HERO, withBehaviours } from '../rules/testing';
import { LINK, linkCommand, type LinkSettings } from './link';
import { linkAction } from './link-target';
import { carriesPart, partOf, SALVAGE, SALVAGE_SIGNALS, salvageCommand, salvageTarget, WRECK, wrecks, type SalvageSettings } from './salvage';
import { unrecalledStep, unrecalledStepWith } from '../step';
import { newUnrecalledData } from './unrecalled-state';

/** Runs Unrecalled's own rules, which sound its alarms and leave its wrecks. */
const play = (...[state, seconds, commands]: Parameters<typeof run>) => run(state, seconds, commands, unrecalledStep);

const LINK_SETTINGS: LinkSettings = { brokenBelow: 0.25, range: 3, lunge: 3.5, reach: 0.15, lungeSeconds: 0.8, seconds: 0.6, heal: 6 };
const SALVAGE_SETTINGS: SalvageSettings = { range: 3, reach: 0.2, dash: 2.5, approachSeconds: 1, seconds: 0.6 };

/** An arena whose brutes always leave a claw in their wrecks and dummies never do. */
function salvageArena(enemies: Array<{ kind: string; x: number; y: number }>): GameState {
  const state = withBehaviours(
    arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, enemies, 1, { ...TEST_HERO, moves: { link: LINK_SETTINGS, salvage: SALVAGE_SETTINGS } }),
    { heroMoves: { link: LINK, salvage: SALVAGE }, abilities: { wreck: WRECK } },
  );
  state.rules.enemies = {
    ...TEST_ENEMIES,
    brute: { ...TEST_ENEMIES.brute!, speed: 0, abilities: { wreck: { parts: ['claw'], chance: 1 } } },
    dummy: { ...TEST_ENEMIES.dummy!, abilities: { wreck: { parts: ['claw'], chance: 0 } } },
  };
  state.game = newUnrecalledData();
  return state;
}

function kill(state: GameState, index: number): void {
  const e = currentLevel(state).enemies[index]!;
  damageEnemy(state, e, e.hp, false, 0, 0, 0, []);
}

describe('salvage', () => {
  it('leaves a wreck carrying its part for as long as wrecks last, and none from a machine that carries nothing', () => {
    const state = salvageArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'dummy', x: 5.5, y: 8 }]);
    const [brute, dummy] = currentLevel(state).enemies;
    kill(state, 0);
    kill(state, 1);
    play(state, DT);
    expect([carriesPart(brute!), brute!.remainsFor]).toEqual([true, 30]);
    expect([carriesPart(dummy!), dummy!.remainsFor]).toEqual([false, 0]);
    play(state, 31);
    expect(carriesPart(brute!)).toBe(false);
  });

  it('gives every wreck a part while U-7 wears nothing, as at the start of the arena', () => {
    const state = salvageArena([{ kind: 'dummy', x: 5.5, y: 8 }, { kind: 'dummy', x: 8, y: 5.5 }]);
    state.game = { ...newUnrecalledData(), slots: { worn: {}, offered: null } };
    const [bare, armed] = currentLevel(state).enemies;
    kill(state, 0);
    play(state, DT);
    expect(carriesPart(bare!)).toBe(true);
    (state.game as ReturnType<typeof newUnrecalledData>).slots!.worn.arm = 'claw';
    kill(state, 1);
    play(state, DT);
    expect(carriesPart(armed!)).toBe(false);
  });

  it('keeps at most so many wrecks with parts, the oldest crumbling first', () => {
    const state = salvageArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'brute', x: 8, y: 7.5 }, { kind: 'brute', x: 8, y: 9.5 }]);
    const keepingTwo = unrecalledStepWith({ seconds: 30, most: 2 });
    const [first, second, third] = currentLevel(state).enemies;
    kill(state, 0);
    run(state, 0.5, [], keepingTwo);
    kill(state, 1);
    run(state, 0.5, [], keepingTwo);
    kill(state, 2);
    run(state, DT, [], keepingTwo);
    expect([first, second, third].map((e) => carriesPart(e!))).toEqual([false, true, true]);
  });

  it('walks up to the wreck, holds its hand in it, then takes the part and lets the wreck crumble', () => {
    const state = salvageArena([{ kind: 'brute', x: 8, y: 5.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    kill(state, 0);
    play(state, DT);
    expect(salvageTarget(state)).toBe(brute);
    const started = play(state, 0.4, [salvageCommand(brute.id)]);
    expect(state.hero.x).toBeGreaterThan(6.5);
    expect(ofType(started, 'Signal').map((s) => s.name)).toEqual([SALVAGE_SIGNALS.started]);
    const taken = play(state, 0.6);
    expect(ofType(taken, 'Signal').map((s) => s.name)).toEqual([SALVAGE_SIGNALS.taken]);
    expect(carriesPart(brute)).toBe(false);
    expect(state.hero.move).toBeNull();
  });

  it('stops when the player walks away, leaving the part, and hits still hurt while it lasts', () => {
    const state = salvageArena([{ kind: 'brute', x: 6.6, y: 5.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    kill(state, 0);
    play(state, DT);
    play(state, 0.2, [salvageCommand(brute.id)]);
    hurtHero(state, 10, []);
    expect(state.hero.hp).toBe(state.hero.maxHp - 10);
    const after = play(state, 2, [{ type: 'walk', x: 1.5, y: 5.5 }]);
    expect(ofType(after, 'Signal').some((s) => s.name === SALVAGE_SIGNALS.taken)).toBe(false);
    expect(carriesPart(brute)).toBe(true);
  });

  it('leaves the part in the wreck of a machine Link finished, for the player to take or leave', () => {
    const state = salvageArena([{ kind: 'brute', x: 7, y: 5.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    brute.hp = 1;
    const events = play(state, 1.5, [linkCommand(brute.id)]);
    expect(brute.dead).toBe(true);
    expect(ofType(events, 'Signal').some((s) => s.name === SALVAGE_SIGNALS.taken)).toBe(false);
    expect(carriesPart(brute)).toBe(true);
    expect(salvageTarget(state)).toBe(brute);
  });

  it("gives the wreck's part: its kind's, or one of a level's own parts for it", () => {
    const state = salvageArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'brute', x: 8, y: 7.5 }]);
    const [first, second] = currentLevel(state).enemies;
    kill(state, 0);
    play(state, DT);
    expect(partOf(state, first!)).toBe('claw');
    kill(state, 1);
    wrecks({ seconds: 30, most: 15 }, { testRoom: { brute: { parts: ['saw', 'thrusters'], chance: 1 } } })(state);
    expect(['saw', 'thrusters']).toContain(partOf(state, second!));
    const taken = play(state, 2, [salvageCommand(second!.id)]);
    const signal = ofType(taken, 'Signal').find((s) => s.name === SALVAGE_SIGNALS.taken);
    expect(signal?.enemyId).toBe(second!.id);
    expect(['saw', 'thrusters']).toContain(partOf(state, second!));
  });

  it('finishes a broken machine before salvaging a wreck', () => {
    const state = salvageArena([{ kind: 'brute', x: 7.5, y: 5.5 }, { kind: 'brute', x: 5.5, y: 7 }]);
    const [standing] = currentLevel(state).enemies;
    kill(state, 1);
    play(state, DT);
    expect(linkAction(state)?.does).toBe('salvage');
    standing!.hp = 1;
    expect(linkAction(state)).toEqual({ does: 'finish', target: standing });
  });
});
