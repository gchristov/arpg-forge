import { describe, expect, it } from 'vitest';
import { damageEnemy } from '../rules/combat';
import { currentLevel, type Enemy, type GameState } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { partCarried } from './carriers';
import { energyOf, energySettings } from './energy';
import { floorParts, PART_SIGNALS } from './parts';
import { partsArena, play, PRESS, signalNames, withWrecks } from './parts-testing';
import { unrecalled } from './unrecalled-state';
import { isWreck, WRECK_SIGNALS } from './wrecks';

/** U-7 at (5.5, 5.5) with wrecks, among `machines`, after a first step that marks the carriers and fills its core. */
function wreckArena(machines: Array<{ kind: string; x: number; y: number }>): { state: GameState; machines: Enemy[] } {
  const state = withWrecks(partsArena(machines));
  play(state, DT);
  return { state, machines: [...currentLevel(state).enemies] };
}

/** Kills a machine outright, and plays a step so it lies as a wreck. */
const kill = (state: GameState, e: Enemy) => {
  damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
  play(state, DT);
};

/** A machine's edge this far from U-7's, east of it: U-7's radius is 0.28 and a brute's and a dummy's 0.3. */
const eastBy = (gap: number) => 5.5 + 0.28 + 0.3 + gap;

describe('a wreck', () => {
  it('lies where the machine fell for its seconds, then crumbles away and is gone once it has faded', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: 9, y: 5.5 }]);
    kill(state, dummy!);
    play(state, 8.9);
    expect([isWreck(dummy!), dummy!.x, dummy!.y]).toEqual([true, 9, 5.5]);
    expect(signalNames(play(state, 0.2))).toContain(WRECK_SIGNALS.crumbled);
    expect(isWreck(dummy!)).toBe(false);
    play(state, 1.1);
    expect(currentLevel(state).enemies).not.toContain(dummy);
  });

  it('keeps a carrier\'s part while it lies, rather than dropping it as the machine falls', () => {
    const { state, machines: [brute] } = wreckArena([{ kind: 'brute', x: 9, y: 5.5 }]);
    const part = partCarried(brute!);
    kill(state, brute!);
    const events = play(state, 1);
    expect(signalNames(events)).not.toContain(PART_SIGNALS.dropped);
    expect([floorParts(state), partCarried(brute!)]).toEqual([[], part]);
  });

  it('doesn\'t block U-7 walking through it', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: 7, y: 5.5 }]);
    unrecalled(state).salvage = 'pressAttack';
    kill(state, dummy!);
    play(state, 3, [{ type: 'walk', x: 8.5, y: 5.5 }]);
    expect(state.hero.x).toBeCloseTo(8.5, 1);
  });
});

describe('salvaging a wreck', () => {
  it('gives back its energy, never past a full core, and uses the wreck up', () => {
    const { state, machines: [a, b] } = wreckArena([{ kind: 'dummy', x: eastBy(0.3), y: 5.5 }, { kind: 'dummy', x: eastBy(0.3), y: 5.9 }]);
    unrecalled(state).salvage = 'pressAttack';
    kill(state, a!);
    kill(state, b!);
    Object.assign(energySettings(state)!, { fightingCooling: 0, restingCooling: 0 });
    energyOf(state).energy = 50;
    let events = play(state, DT, [PRESS]);
    expect(energyOf(state).energy).toBeCloseTo(65);
    expect(ofType(events, 'Signal').find((s) => s.name === WRECK_SIGNALS.salvaged)?.amount).toBeCloseTo(15);
    energyOf(state).energy = 95;
    events = play(state, DT, [PRESS]);
    expect(energyOf(state).energy).toBe(100);
    expect(ofType(events, 'Signal').find((s) => s.name === WRECK_SIGNALS.salvaged)?.amount).toBeCloseTo(5);
    expect([isWreck(a!), isWreck(b!)]).toEqual([false, false]);
  });

  it('pops a carrier\'s part out where its wreck lies', () => {
    const { state, machines: [brute] } = wreckArena([{ kind: 'brute', x: eastBy(0.3), y: 5.5 }]);
    unrecalled(state).salvage = 'pressAttack';
    const part = partCarried(brute!);
    kill(state, brute!);
    const events = play(state, DT, [PRESS]);
    expect(signalNames(events)).toContain(PART_SIGNALS.dropped);
    expect(ofType(events, 'Signal').find((s) => s.name === PART_SIGNALS.dropped)?.kind).toBe(part);
    expect(partCarried(brute!)).toBeNull();
  });
});

describe('salvaging by walking over', () => {
  it('is how U-7 salvages to start with: it takes every wreck it steps onto', () => {
    const { state, machines } = wreckArena([{ kind: 'dummy', x: 7.5, y: 5.5 }, { kind: 'dummy', x: 9, y: 5.7 }]);
    expect(unrecalled(state).salvage).toBe('walkOver');
    for (const e of machines) kill(state, e);
    play(state, 0.5);
    const events = play(state, 3, [{ type: 'walk', x: 11, y: 5.5 }]);
    expect(signalNames(events).filter((name) => name === WRECK_SIGNALS.salvaged)).toHaveLength(2);
  });

  it('leaves one U-7 stands beside, or walks off from, or passes close by without stepping onto it', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: eastBy(0.3), y: 5.5 }]);
    kill(state, dummy!);
    play(state, 2);
    expect(isWreck(dummy!)).toBe(true);
    play(state, 1, [{ type: 'walk', x: 3, y: 5.5 }]);
    expect(isWreck(dummy!)).toBe(true);
    play(state, 3, [{ type: 'walk', x: 10, y: 6.3 }]);
    expect(isWreck(dummy!)).toBe(true);
  });

  it('leaves one that has only just fallen as U-7 walks on over it', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: eastBy(0.3), y: 5.5 }]);
    kill(state, dummy!);
    play(state, 0.15, [{ type: 'walk', x: 10, y: 5.5 }]);
    expect(isWreck(dummy!)).toBe(true);
  });

  it('takes nothing while U-7 salvages by pressing attack', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: 7.5, y: 5.5 }]);
    unrecalled(state).salvage = 'pressAttack';
    kill(state, dummy!);
    play(state, 0.5);
    play(state, 3, [{ type: 'walk', x: 11, y: 5.5 }]);
    expect(isWreck(dummy!)).toBe(true);
  });
});

describe('salvaging by pressing attack', () => {
  it('takes the nearest wreck within reach when nothing standing is there to aim at', () => {
    const { state, machines: [near, far] } = wreckArena([{ kind: 'dummy', x: eastBy(0.2), y: 5.5 }, { kind: 'dummy', x: 5.5, y: 5.5 + 0.58 + 0.5 }]);
    unrecalled(state).salvage = 'pressAttack';
    kill(state, near!);
    kill(state, far!);
    play(state, DT, [PRESS]);
    expect([isWreck(near!), isWreck(far!)]).toEqual([false, true]);
  });

  it('swings at a standing machine in aim instead, leaving the wreck', () => {
    const { state, machines: [wreck, standing] } = wreckArena([{ kind: 'dummy', x: eastBy(0.2), y: 5.5 }, { kind: 'dummy', x: 7.5, y: 5.5 }]);
    unrecalled(state).salvage = 'pressAttack';
    kill(state, wreck!);
    const events = play(state, 0.5, [PRESS]);
    expect(isWreck(wreck!)).toBe(true);
    expect(ofType(events, 'EnemyDamaged').map((e) => e.enemyId)).toContain(standing!.id);
  });

  it('does nothing of the kind while U-7 salvages by walking over: the press swings', () => {
    const { state, machines: [wreck] } = wreckArena([{ kind: 'dummy', x: eastBy(0.2), y: 5.5 }]);
    kill(state, wreck!);
    play(state, DT, [PRESS]);
    expect(isWreck(wreck!)).toBe(true);
  });
});
