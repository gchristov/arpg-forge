import { describe, expect, it } from 'vitest';
import { hurtHero, killEnemy } from '../rules/combat';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { DT, run } from '../rules/testing';
import { unrecalledStepWith } from '../step';
import { PART_SIGNALS } from './carriers';
import { SWING_SIGNALS } from './combo-blows';
import { partsArena, play, PRESS, signalNames } from './parts-testing';
import { carriesPart, SALVAGE_MOVE, SALVAGE_SIGNALS, salvageTarget } from './salvage';

/** The machine at `index` dies of something other than U-7's hits, which never kill a carrier. */
function kill(state: GameState, index: number): void {
  killEnemy(state, currentLevel(state).enemies[index]!, []);
}

/** A carrier and a machine that carries nothing, killed outright after they've been rolled for. */
function killedCarrier() {
  const state = partsArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'dummy', x: 5.5, y: 8 }]);
  play(state, DT);
  const [brute, dummy] = currentLevel(state).enemies;
  kill(state, 0);
  kill(state, 1);
  const events = play(state, DT);
  return { state, brute: brute!, dummy: dummy!, events };
}

describe('a carrier that dies of something other than Link', () => {
  it('leaves its part in its wreck for as long as wrecks last, and a machine that carries nothing leaves none', () => {
    const { state, brute, dummy, events } = killedCarrier();
    expect(signalNames(events)).toEqual([]);
    expect([carriesPart(brute), brute.remainsFor]).toEqual([true, 30]);
    expect([carriesPart(dummy), dummy.remainsFor]).toEqual([false, 0]);
    expect(salvageTarget(state)).toBe(brute);
    play(state, 31);
    expect(carriesPart(brute)).toBe(false);
  });
});

describe('salvage', () => {
  it('keeps at most so many wrecks with parts, the oldest crumbling first', () => {
    const state = partsArena([{ kind: 'brute', x: 8, y: 5.5 }, { kind: 'brute', x: 8, y: 7.5 }, { kind: 'brute', x: 8, y: 9.5 }]);
    const keepingTwo = unrecalledStepWith({ seconds: 30, most: 2 });
    run(state, DT, [], keepingTwo);
    const [first, second, third] = currentLevel(state).enemies;
    kill(state, 0);
    run(state, 0.5, [], keepingTwo);
    kill(state, 1);
    run(state, 0.5, [], keepingTwo);
    kill(state, 2);
    run(state, DT, [], keepingTwo);
    expect([first, second, third].map((e) => carriesPart(e!))).toEqual([false, true, true]);
  });

  it('is what a press of attack does with no machine in aim and a wreck with a part in reach', () => {
    const { state, brute } = killedCarrier();
    const started = play(state, 0.4, [PRESS]);
    expect(state.hero.move?.name).toBe(SALVAGE_MOVE);
    expect(state.hero.x).toBeGreaterThan(6.5);
    expect(signalNames(started)).toEqual([SALVAGE_SIGNALS.started]);
    const taken = play(state, 0.6);
    expect(signalNames(taken)).toEqual([PART_SIGNALS.taken]);
    expect(carriesPart(brute)).toBe(false);
    expect(state.hero.move).toBeNull();
  });

  it('carries on to take the part while attack is mashed', () => {
    const { state, brute } = killedCarrier();
    const events = play(state, DT, [PRESS]);
    for (let t = 0; t < 1.5 && carriesPart(brute); t += 0.25) {
      events.push(...play(state, 0.25, [PRESS]));
    }
    expect(signalNames(events)).toContain(PART_SIGNALS.taken);
    expect(carriesPart(brute)).toBe(false);
  });

  it('gives way to a machine in aim: the press hits the machine', () => {
    const { state } = killedCarrier();
    currentLevel(state).enemies.push(makeEnemy(state, 'dummy', 5.5, 6.4, 1));
    const events = play(state, 0.3, [PRESS]);
    expect(state.hero.move).toBeNull();
    expect(signalNames(events)).toContain(SWING_SIGNALS.swung);
  });

  it('stops when the player walks away, leaving the part, and hits still hurt while it lasts', () => {
    const { state, brute } = killedCarrier();
    play(state, 0.2, [PRESS]);
    hurtHero(state, 10, []);
    expect(state.hero.hp).toBe(state.hero.maxHp - 10);
    const after = play(state, 2, [{ type: 'walk', x: 1.5, y: 5.5 }]);
    expect(signalNames(after)).not.toContain(PART_SIGNALS.taken);
    expect(carriesPart(brute)).toBe(true);
  });
});
