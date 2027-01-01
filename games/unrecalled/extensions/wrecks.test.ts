import { describe, expect, it } from 'vitest';
import { damageEnemy } from '../rules/combat';
import { currentLevel, type Enemy, type GameState } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { alliesStanding, ALLY_SIGNALS } from './allies';
import { partCarried } from './carriers';
import { SWING_SIGNALS } from './combo-blows';
import { energyOf, energySettings } from './energy';
import { floorParts, PART_SIGNALS, wears, type PartId } from './parts';
import { partsArena, play, PRESS, signalNames, withAllies, withWrecks } from './parts-testing';
import { isWreck, WRECK_SIGNALS } from './wrecks';

/** U-7 at (5.5, 5.5) with wrecks, among `machines`, after a first step that marks the carriers and fills its core. */
function wreckArena(machines: Array<{ kind: string; x: number; y: number }>): { state: GameState; machines: Enemy[] } {
  const state = withWrecks(partsArena(machines));
  play(state, DT);
  return { state, machines: [...currentLevel(state).enemies] };
}

/** Kills a machine outright, as any blow might, U-7's or an ally's, and plays a step so it lies as a wreck. */
const kill = (state: GameState, e: Enemy) => {
  damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
  return play(state, DT);
};

/** A machine's edge this far from U-7's, east of it: U-7's radius is 0.28 and a brute's and a dummy's 0.3. */
const eastBy = (gap: number) => 5.5 + 0.28 + 0.3 + gap;

const salvagedAmount = (events: ReturnType<typeof play>) =>
  ofType(events, 'Signal').find((s) => s.name === WRECK_SIGNALS.salvaged)?.amount;

describe('a machine dying', () => {
  it('gives U-7 its energy at once, wherever U-7 is, never past a full core', () => {
    const { state, machines: [a, b] } = wreckArena([{ kind: 'dummy', x: 9, y: 5.5 }, { kind: 'dummy', x: 9, y: 7 }]);
    Object.assign(energySettings(state)!, { fightingCooling: 0, restingCooling: 0 });
    energyOf(state).energy = 50;
    let events = kill(state, a!);
    expect(energyOf(state).energy).toBeCloseTo(65);
    expect(salvagedAmount(events)).toBeCloseTo(15);
    energyOf(state).energy = 95;
    events = kill(state, b!);
    expect(energyOf(state).energy).toBe(100);
    expect(salvagedAmount(events)).toBeCloseTo(5);
  });

  it('gives it only once, as it falls', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: 9, y: 5.5 }]);
    kill(state, dummy!);
    expect(signalNames(play(state, 5))).not.toContain(WRECK_SIGNALS.salvaged);
  });

  it('throws a carrier\'s part out onto the floor past where it fell, which U-7 wears only once it walks to it', () => {
    const { state, machines: [brute] } = wreckArena([{ kind: 'brute', x: 9, y: 5.5 }]);
    const part = partCarried(brute!) as PartId;
    expect(part).not.toBeNull();
    const events = kill(state, brute!);
    expect(ofType(events, 'Signal').find((s) => s.name === PART_SIGNALS.dropped)?.kind).toBe(part);
    expect(partCarried(brute!)).toBeNull();
    play(state, 2);
    expect(floorParts(state).map((p) => p.part)).toEqual([part]);
    expect(wears(state, part)).toBe(false);
    const [lying] = floorParts(state);
    play(state, 4, [{ type: 'walk', x: lying!.x, y: lying!.y }]);
    expect(wears(state, part)).toBe(true);
    expect(floorParts(state)).toEqual([]);
  });
});

describe('a part thrown from a wreck', () => {
  it('lands out of U-7\'s reach, even when U-7 fought at the machine\'s side, so U-7 walks over to take it', () => {
    const { state, machines: [brute] } = wreckArena([{ kind: 'brute', x: 6.3, y: 5.5 }]);
    const part = partCarried(brute!) as PartId;
    kill(state, brute!);
    play(state, 2);
    expect(wears(state, part)).toBe(false);
    const [lying] = floorParts(state);
    expect(lying!.x).toBeGreaterThan(brute!.x);
  });
});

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

  it('doesn\'t block U-7 walking through it, and isn\'t used by it', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: 7, y: 5.5 }]);
    kill(state, dummy!);
    const events = play(state, 3, [{ type: 'walk', x: 8.5, y: 5.5 }]);
    expect(state.hero.x).toBeCloseTo(8.5, 1);
    expect(signalNames(events)).not.toContain(WRECK_SIGNALS.salvaged);
    expect(isWreck(dummy!)).toBe(true);
  });

  it('is left by a press of attack beside it, which swings', () => {
    const { state, machines: [dummy] } = wreckArena([{ kind: 'dummy', x: eastBy(0.2), y: 5.5 }]);
    kill(state, dummy!);
    const events = play(state, 0.5, [PRESS]);
    expect(signalNames(events)).toContain(SWING_SIGNALS.swung);
    expect(signalNames(events)).not.toContain(WRECK_SIGNALS.salvaged);
    expect(isWreck(dummy!)).toBe(true);
  });

  it('can still be Linked onto, a carrier\'s rising with no part left to pop out', () => {
    const state = withAllies(partsArena([{ kind: 'brute', x: 6.9, y: 5.5 }]));
    play(state, DT);
    const brute = currentLevel(state).enemies[0]!;
    kill(state, brute);
    expect(floorParts(state)).toHaveLength(1);
    const events = play(state, 3, [{ type: 'link' }]);
    expect(signalNames(events)).toContain(ALLY_SIGNALS.raised);
    expect(signalNames(events)).not.toContain(PART_SIGNALS.dropped);
    expect(alliesStanding(state)).toBe(1);
  });
});
