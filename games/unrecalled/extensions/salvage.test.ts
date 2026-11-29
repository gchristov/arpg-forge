import { describe, expect, it } from 'vitest';
import { useAbilities } from '../../../engine/sim/abilities';
import { damageEnemy, hurtHero } from '../../../engine/sim/combat';
import { useHeroMoves } from '../../../engine/sim/hero-moves';
import { currentLevel, type GameState } from '../../../engine/sim/state';
import { arena, DT, ofType, OPEN_ROOM, run, TEST_ENEMIES, TEST_HERO } from '../../../engine/sim/testing';
import { LINK, linkCommand, type LinkSettings } from './link';
import { linkAction } from './link-target';
import { carriesPart, SALVAGE, SALVAGE_SIGNALS, salvageCommand, salvageTarget, wrecks, type SalvageSettings } from './salvage';

const LINK_SETTINGS: LinkSettings = { brokenBelow: 0.25, range: 3, lunge: 3.5, reach: 0.15, lungeSeconds: 0.8, seconds: 0.6, heal: 6 };
const SALVAGE_SETTINGS: SalvageSettings = { range: 3, reach: 0.2, dash: 2.5, approachSeconds: 1, seconds: 0.6 };

/** An arena whose brutes always leave a claw in their wrecks and dummies never do, wrecks lasting 30 s, at most `most`. */
function salvageArena(enemies: Array<{ kind: string; x: number; y: number }>, most = 15): GameState {
  useHeroMoves({ link: LINK, salvage: SALVAGE });
  useAbilities({ wreck: wrecks({ seconds: 30, most }) });
  const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, enemies, 1, { ...TEST_HERO, moves: { link: LINK_SETTINGS, salvage: SALVAGE_SETTINGS } });
  state.rules.enemies = {
    ...TEST_ENEMIES,
    brute: { ...TEST_ENEMIES.brute!, speed: 0, abilities: { wreck: { part: 'claw', chance: 1 } } },
    dummy: { ...TEST_ENEMIES.dummy!, abilities: { wreck: { part: 'claw', chance: 0 } } },
  };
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
    run(state, DT);
    expect([carriesPart(brute!), brute!.remainsFor]).toEqual([true, 30]);
    expect([carriesPart(dummy!), dummy!.remainsFor]).toEqual([false, 0]);
    run(state, 31);
    expect(carriesPart(brute!)).toBe(false);
  });

  it('keeps at most so many wrecks with parts, the oldest crumbling first', () => {
    const state = salvageArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'brute', x: 8, y: 7.5 }, { kind: 'brute', x: 8, y: 9.5 }], 2);
    const [first, second, third] = currentLevel(state).enemies;
    kill(state, 0);
    run(state, 0.5);
    kill(state, 1);
    run(state, 0.5);
    kill(state, 2);
    run(state, DT);
    expect([first, second, third].map((e) => carriesPart(e!))).toEqual([false, true, true]);
  });

  it('walks up to the wreck, holds its hand in it, then takes the part and lets the wreck crumble', () => {
    const state = salvageArena([{ kind: 'brute', x: 8, y: 5.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    kill(state, 0);
    run(state, DT);
    expect(salvageTarget(state)).toBe(brute);
    const started = run(state, 0.4, [salvageCommand(brute.id)]);
    expect(state.hero.x).toBeGreaterThan(6.5);
    expect(ofType(started, 'Signal').map((s) => s.name)).toEqual([SALVAGE_SIGNALS.started]);
    const taken = run(state, 0.6);
    expect(ofType(taken, 'Signal').map((s) => s.name)).toEqual([SALVAGE_SIGNALS.taken]);
    expect(carriesPart(brute)).toBe(false);
    expect(state.hero.move).toBeNull();
  });

  it('stops when the player walks away, leaving the part, and hits still hurt while it lasts', () => {
    const state = salvageArena([{ kind: 'brute', x: 6.6, y: 5.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    kill(state, 0);
    run(state, DT);
    run(state, 0.2, [salvageCommand(brute.id)]);
    hurtHero(state, 10, []);
    expect(state.hero.hp).toBe(state.hero.maxHp - 10);
    const after = run(state, 2, [{ type: 'walk', x: 1.5, y: 5.5 }]);
    expect(ofType(after, 'Signal').some((s) => s.name === SALVAGE_SIGNALS.taken)).toBe(false);
    expect(carriesPart(brute)).toBe(true);
  });

  it('takes the part there and then when Link finishes the machine, leaving an empty wreck', () => {
    const state = salvageArena([{ kind: 'brute', x: 7, y: 5.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    brute.hp = 1;
    const events = run(state, 1.5, [linkCommand(brute.id)]);
    expect(brute.dead).toBe(true);
    expect(ofType(events, 'Signal').filter((s) => s.name === SALVAGE_SIGNALS.taken)).toHaveLength(1);
    expect(carriesPart(brute)).toBe(false);
    expect(salvageTarget(state)).toBeNull();
  });

  it('finishes a broken machine before salvaging a wreck', () => {
    const state = salvageArena([{ kind: 'brute', x: 7.5, y: 5.5 }, { kind: 'brute', x: 5.5, y: 7 }]);
    const [standing] = currentLevel(state).enemies;
    kill(state, 1);
    run(state, DT);
    expect(linkAction(state)?.does).toBe('salvage');
    standing!.hp = 1;
    expect(linkAction(state)).toEqual({ does: 'finish', target: standing });
  });
});
