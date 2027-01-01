import { describe, expect, it } from 'vitest';
import { U7_FIGHTING } from '../content/hero';
import { hurtHero } from '../rules/combat';
import type { Command, GameState, SimEvent } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { arenaCommand } from './arena-switches';
import { COMBO_SIGNALS, type HitKind } from './combo';
import { SWING_SIGNALS } from './combo-blows';
import { DASH_SIGNAL, dashCommand } from './dash';
import { ENERGY_SIGNALS, energyOf, maxEnergyAt, overheated } from './energy';
import { PALM_BLAST_SETTINGS, PRESS, partsArena, play, wearing, withEnergy } from './parts-testing';
import { PALM_BLAST_SIGNALS } from './palm-blast';

const CAST: Command = { type: 'palmBlast' };
/** Long enough for a test hit to end, and not for the combo to start again. */
const BETWEEN_HITS = 0.5;
/** The same for the spent jab, twice as slow in the test's energy. */
const BETWEEN_SPENT = 0.7;
/** Long enough for a cast of the palm blast to be over. */
const CAST_SECONDS = PALM_BLAST_SETTINGS.windUp + PALM_BLAST_SETTINGS.followThrough + 2 * DT;
/** No cooling, so what's spent can be read exactly. */
const NO_COOLING = { fightingCooling: 0, restingCooling: 0 };

/**
 * U-7 with energy (`changes` to the test's), full, beside a dummy that can't die, wearing `parts`; the combo with the
 * blade worn is punch, hook, slash, sweep, slam.
 */
function charged(changes = {}, ...parts: Parameters<typeof wearing>[1][]): GameState {
  const state = withEnergy(partsArena([{ kind: 'dummy', x: 6.4, y: 5.5 }]), changes);
  state.deathless.enemies = true;
  wearing(state, ...parts);
  play(state, DT);
  return state;
}

const signals = (events: SimEvent[], name: string) => ofType(events, 'Signal').filter((s) => s.name === name);

/**
 * Presses attack `times`, each `between` seconds after the last: the hits played, and whether each came down with the
 * blade.
 */
function swings(state: GameState, times: number, between = BETWEEN_HITS): Array<{ kind: HitKind; blade: boolean }> {
  const played = [];
  for (let k = 0; k < times; k++) {
    for (const s of signals(play(state, between, [PRESS]), SWING_SIGNALS.swung)) {
      played.push({ kind: s.kind as HitKind, blade: s.blade === true });
    }
  }
  return played;
}

/** U-7 drained to nothing and overheated. */
function overheat(state: GameState): void {
  energyOf(state).energy = 0;
  energyOf(state).overheated = true;
}

/** What a press of attack deals the dummy and how long its wind-up is, from the press's signals. */
function blow(state: GameState, between = BETWEEN_HITS): { kind?: string; spent: boolean; dealt: number; windUp: number } {
  const events = play(state, between, [PRESS]);
  const [swung] = signals(events, SWING_SIGNALS.swung);
  return {
    kind: swung?.kind, spent: swung?.spent === true, windUp: swung?.seconds ?? 0,
    dealt: ofType(events, 'EnemyDamaged').reduce((sum, e) => sum + e.amount, 0),
  };
}

const energy = (state: GameState) => energyOf(state).energy;

/** Rests, doing nothing, until U-7 is no longer overheated, for at most `seconds`. */
function coolDown(state: GameState, seconds = 10): void {
  for (let t = 0; t < seconds && overheated(state); t += DT) play(state, DT);
}

describe('energy', () => {
  it('starts full, at the most U-7 holds at its level', () => {
    const state = charged();
    expect(energyOf(state)).toMatchObject({ energy: 100, maxEnergy: 100, overheated: false });
  });

  it('is spent by each fist hit at its own cost, the jab 2, the hook 4 and the slam 6', () => {
    const state = charged(NO_COOLING);
    const after = [];
    for (let k = 0; k < 6; k++) {
      swings(state, 1);
      after.push(energy(state));
    }
    expect(after).toEqual([98, 94, 88, 86, 82, 76]);
  });

  it('is spent by each blow of the blade at the blade\'s cost, the slam with the blade among them', () => {
    const state = charged(NO_COOLING, 'plasmaBlade');
    const after = [];
    for (let k = 0; k < 5; k++) {
      swings(state, 1);
      after.push(energy(state));
    }
    expect(after).toEqual([98, 94, 84, 74, 64]);
  });

  it('short of the blade\'s cost plays the fist hit in its place, which takes the last of what\'s left, overheating U-7', () => {
    const state = charged(NO_COOLING, 'plasmaBlade');
    swings(state, 2);
    energyOf(state).energy = 5;
    expect(swings(state, 1)).toEqual([{ kind: 'punch', blade: false }]);
    expect(energy(state)).toBe(3);
    const events = play(state, BETWEEN_HITS, [PRESS]);
    expect(signals(events, SWING_SIGNALS.swung).map((s) => s.kind)).toEqual(['hook']);
    expect(signals(events, ENERGY_SIGNALS.overheated)).toHaveLength(1);
    expect(energyOf(state)).toMatchObject({ energy: 0, overheated: true });
  });

  it('short of the blade\'s cost plays the fist hit in each blade hit\'s place, folding the blade, the combo going on', () => {
    const state = charged({ ...NO_COOLING, fistHits: { punch: 0, hook: 0, slam: 0 } }, 'plasmaBlade');
    const out = swings(state, 3);
    expect(out.at(-1)).toEqual({ kind: 'slashA', blade: true });
    energyOf(state).energy = 9;
    const events: SimEvent[] = [];
    const kinds = [];
    for (let k = 0; k < 7; k++) {
      const step = play(state, BETWEEN_HITS, [PRESS]);
      events.push(...step);
      kinds.push(...signals(step, SWING_SIGNALS.swung).map((s) => [s.kind, s.blade === true]));
    }
    // The sweep's step played as the hook, then the slam bare-handed, and on round again: jab, hook, jab, hook.
    expect(kinds).toEqual([
      ['hook', false], ['slam', false], ['punch', false], ['hook', false], ['punch', false], ['hook', false], ['slam', false],
    ]);
    expect(signals(events, COMBO_SIGNALS.bladeIn)).toHaveLength(1);
    expect(signals(events, COMBO_SIGNALS.bladeOut)).toEqual([]);
  });

  it('brings the whole combo back once U-7 has cooled enough', () => {
    const state = charged({}, 'plasmaBlade');
    overheat(state);
    expect(swings(state, 3, BETWEEN_SPENT).map((s) => s.kind)).toEqual(['punch', 'punch', 'punch']);
    const events: SimEvent[] = [];
    for (let t = 0; t < 10 && overheated(state); t += DT) events.push(...play(state, DT));
    expect(signals(events, ENERGY_SIGNALS.cooled)).toHaveLength(1);
    expect(energy(state)).toBeGreaterThanOrEqual(100 / 3);
    expect(energy(state)).toBeLessThan(100 / 3 + 1);
    expect(swings(state, 3)).toEqual([
      { kind: 'punch', blade: false }, { kind: 'hook', blade: false }, { kind: 'slashA', blade: true },
    ]);
  });

  it('locks the blade and the EMP once drained to nothing, until cooled back to the unlock share', () => {
    const state = charged({ unlockAt: 0.7 }, 'plasmaBlade', 'palmBlast');
    play(state, CAST_SECONDS, [CAST]);
    energyOf(state).energy = 3;
    swings(state, 3);
    expect(overheated(state)).toBe(true);
    const refused = play(state, DT, [CAST]);
    expect(signals(refused, PALM_BLAST_SIGNALS.cast)).toEqual([]);
    expect(signals(refused, ENERGY_SIGNALS.short).map((s) => s.kind)).toEqual(['palmBlast']);
    // Enough for the EMP, and still locked until 70.
    while (energy(state) < 62) play(state, DT);
    expect(overheated(state)).toBe(true);
    expect(signals(play(state, DT, [CAST]), PALM_BLAST_SIGNALS.cast)).toEqual([]);
    coolDown(state);
    expect(signals(play(state, CAST_SECONDS, [CAST]), PALM_BLAST_SIGNALS.cast)).toHaveLength(1);
  });

  it('overheated, plays a spent jab for every press: free, weaker and slower, the combo staying where it was', () => {
    const state = charged(NO_COOLING);
    const jab = blow(state);
    expect(jab).toMatchObject({ kind: 'punch', spent: false });
    swings(state, 1);
    overheat(state);
    const spentJabs = [blow(state, BETWEEN_SPENT), blow(state, BETWEEN_SPENT), blow(state, BETWEEN_SPENT)];
    for (const spentJab of spentJabs) {
      expect(spentJab).toMatchObject({ kind: 'punch', spent: true });
      expect(spentJab.dealt).toBe(jab.dealt / 2);
      expect(spentJab.windUp).toBeCloseTo(jab.windUp * 2, 5);
    }
    expect(energyOf(state)).toMatchObject({ energy: 0, overheated: true });
    // Cooled, the combo goes on from the slam the spent jabs stood in for.
    energyOf(state).energy = 50;
    energyOf(state).overheated = false;
    expect(swings(state, 1).map((s) => s.kind)).toEqual(['slam']);
  });

  it('cools at rest while U-7 throws spent jabs, which draw nothing', () => {
    const state = charged({ fightingCooling: 0, restingCooling: 20, restAfter: 1 });
    overheat(state);
    swings(state, 3, BETWEEN_SPENT);
    expect(energy(state)).toBeGreaterThan(0);
  });

  it('never locks walking', () => {
    const state = charged();
    overheat(state);
    play(state, 1);
    const x = state.hero.x;
    // Away from the machine it's been fighting, which stands its ground.
    play(state, 0.5, [{ type: 'walk', x: x - 3, y: state.hero.y }]);
    expect(state.hero.x).toBeLessThan(x - 1);
  });

  it('cools slowly while U-7 fights and faster once it hasn\'t for a while', () => {
    const state = charged({ fightingCooling: 2, restingCooling: 20, restAfter: 1 });
    energyOf(state).energy = 20;
    play(state, 0.5, [PRESS]);
    // Less the jab's 2.
    expect(energy(state)).toBeCloseTo(19, 5);
    play(state, 1.5);
    const rested = energy(state);
    play(state, 0.5);
    expect(energy(state) - rested).toBeCloseTo(10, 5);
  });

  it('is full again when U-7 goes down and gets up, and from the arena\'s Reset', () => {
    const state = charged({}, 'plasmaBlade');
    energyOf(state).energy = 0;
    energyOf(state).overheated = true;
    hurtHero(state, 1000, []);
    play(state, DT);
    play(state, DT, [{ type: 'respawn' }]);
    expect(energyOf(state)).toMatchObject({ energy: 100, overheated: false });
    energyOf(state).energy = 0;
    energyOf(state).overheated = true;
    arenaCommand(state, { type: 'refillEnergy' }, []);
    expect(energyOf(state)).toMatchObject({ energy: 100, overheated: false });
  });

  it('holds more each level, full again as it levels', () => {
    const state = charged();
    energyOf(state).energy = 10;
    play(state, 2 * DT, [{ type: 'shiftHeroLevel', by: 2 }]);
    expect(energyOf(state)).toMatchObject({ energy: 140, maxEnergy: 140 });
  });
});

describe('the EMP on energy', () => {
  it('spends its cost, and fires again at once with enough left, with no cooldown', () => {
    const state = charged({ ...NO_COOLING, most: 150 }, 'palmBlast');
    expect(signals(play(state, CAST_SECONDS, [CAST]), PALM_BLAST_SIGNALS.cast)).toHaveLength(1);
    expect(energy(state)).toBe(90);
    expect(signals(play(state, CAST_SECONDS, [CAST]), PALM_BLAST_SIGNALS.cast)).toHaveLength(1);
    expect(energy(state)).toBe(30);
  });

  it('can\'t fire without enough, telling the HUD, and spends nothing', () => {
    const state = charged(NO_COOLING, 'palmBlast');
    energyOf(state).energy = 59;
    const events = play(state, CAST_SECONDS, [CAST]);
    expect(signals(events, PALM_BLAST_SIGNALS.cast)).toEqual([]);
    expect(signals(events, ENERGY_SIGNALS.short)).toMatchObject([{ kind: 'palmBlast', left: 59 }]);
    expect(energy(state)).toBe(59);
  });

  it('fires once on a full core at level 1, and twice at level 2', () => {
    const casts = (level: number) => {
      const state = charged({}, 'palmBlast');
      play(state, 2 * DT, [{ type: 'shiftHeroLevel', by: level - 1 }]);
      let cast = 0;
      for (let k = 0; k < 3; k++) cast += signals(play(state, CAST_SECONDS, [CAST]), PALM_BLAST_SIGNALS.cast).length;
      return cast;
    };
    expect(casts(1)).toBe(1);
    expect(casts(2)).toBe(2);
  });

  it('buys three to four fist combos on a full core at level 1 by U-7\'s own numbers, or one and an EMP, and two EMPs only from level 4', () => {
    const { energy: settings } = U7_FIGHTING;
    const full = maxEnergyAt(settings, 1);
    const { punch, hook, slam } = settings.fistHits;
    const fistCombo = punch + hook + slam;
    expect(full / fistCombo).toBeGreaterThanOrEqual(3);
    expect(full / fistCombo).toBeLessThanOrEqual(4);
    expect(fistCombo + settings.palmBlast).toBeLessThanOrEqual(full);
    expect(2 * settings.palmBlast).toBeGreaterThan(full);
    expect(2 * settings.palmBlast).toBeLessThanOrEqual(maxEnergyAt(settings, 4));
  });

  it('costs U-7 less for each fist hit than for a blow of the blade, the jab least and the slam most', () => {
    const { fistHits, bladeHit } = U7_FIGHTING.energy;
    expect(fistHits.punch).toBeLessThan(fistHits.hook);
    expect(fistHits.hook).toBeLessThan(fistHits.slam);
    expect(fistHits.slam).toBeLessThan(bladeHit);
  });
});

describe('the dash on energy', () => {
  it('spends its small cost', () => {
    const state = charged(NO_COOLING, 'thrusters');
    expect(signals(play(state, 0.4, [dashCommand()]), DASH_SIGNAL)).toHaveLength(1);
    expect(energy(state)).toBe(95);
  });

  it('works while overheated if there\'s enough for it, and not with less, telling the HUD', () => {
    const state = charged(NO_COOLING, 'thrusters');
    energyOf(state).energy = 6;
    energyOf(state).overheated = true;
    expect(signals(play(state, 0.8, [dashCommand()]), DASH_SIGNAL)).toHaveLength(1);
    expect(energy(state)).toBe(1);
    const events = play(state, 0.8, [dashCommand()]);
    expect(signals(events, DASH_SIGNAL)).toEqual([]);
    expect(signals(events, ENERGY_SIGNALS.short).map((s) => s.kind)).toEqual(['dash']);
  });
});
