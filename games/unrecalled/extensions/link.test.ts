import { describe, expect, it } from 'vitest';
import { hurtHero } from '../rules/combat';
import { currentLevel } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { isCarrier, PART_SIGNALS } from './carriers';
import { COMBO_HITS } from './combo';
import { SWING_SIGNALS } from './combo-blows';
import { isBroken, LINK_MOVE, LINK_SIGNALS } from './link';
import { breakDown, partsArena, play, PRESS, signalNames } from './parts-testing';
import { carriesPart } from './salvage';
import { unrecalled } from './unrecalled-state';

describe('Link, on the attack button', () => {
  it('counts a machine as broken at a quarter of its health or less, and never a boss', () => {
    const state = partsArena([{ kind: 'brute', x: 7.5, y: 5.5 }, { kind: 'lord', x: 5.5, y: 7.5 }]);
    const [brute, lord] = currentLevel(state).enemies;
    brute!.hp = brute!.maxHp * 0.3;
    expect(isBroken(state, brute!)).toBe(false);
    brute!.hp = brute!.maxHp * 0.25;
    expect(isBroken(state, brute!)).toBe(true);
    lord!.hp = 1;
    expect(isBroken(state, lord!)).toBe(false);
  });

  it('turns the next press into Link when the machine it aims at is a broken carrier, in a hit\'s reach or further off', () => {
    for (const x of [6.25, 7.2]) {
      const state = partsArena([{ kind: 'brute', x, y: 5.5 }]);
      play(state, DT);
      const brute = breakDown(state, 0);
      expect(isCarrier(brute)).toBe(true);
      const events = play(state, 0.3, [PRESS]);
      expect(state.hero.move?.name, String(x)).toBe(LINK_MOVE);
      expect(signalNames(events)).toContain(LINK_SIGNALS.handIn);
      expect(signalNames(events)).not.toContain(SWING_SIGNALS.swung);
    }
  });

  it('never Links a broken machine that carries nothing, nor a boss: the combo just hits them', () => {
    for (const kind of ['dummy', 'lord']) {
      const state = partsArena([{ kind, x: 6.5, y: 5.5 }]);
      play(state, DT);
      const machine = breakDown(state, 0);
      expect(isCarrier(machine)).toBe(kind === 'lord');
      const events = play(state, 0.3, [PRESS]);
      expect(state.hero.move, kind).toBeNull();
      expect(signalNames(events), kind).toContain(SWING_SIGNALS.swung);
    }
  });

  it('tears the part out as the machine dies, gives it to U-7 and patches it up a little', () => {
    const state = partsArena([{ kind: 'brute', x: 7.2, y: 5.5 }]);
    play(state, DT);
    const brute = breakDown(state, 0);
    state.hero.hp = 50;
    const events = play(state, 1.2, [PRESS]);
    expect(brute.dead).toBe(true);
    expect(signalNames(events).filter((n) => n === LINK_SIGNALS.finished || n === PART_SIGNALS.taken)).toEqual([LINK_SIGNALS.finished, PART_SIGNALS.taken]);
    expect(signalNames(events)).not.toContain(PART_SIGNALS.lost);
    expect(ofType(events, 'Healed').map((h) => h.amount)).toEqual([6]);
    expect(carriesPart(brute)).toBe(false);
    expect(state.hero.move).toBeNull();
  });

  it('keeps the combo\'s place: the next press after it plays the hit that was next before', () => {
    const state = partsArena([{ kind: 'brute', x: 6.5, y: 5.5 }]);
    play(state, DT);
    play(state, 0.4, [PRESS]);
    play(state, 0.4, [PRESS]);
    expect(unrecalled(state).combo.step).toBe(2);
    const brute = breakDown(state, 0);
    play(state, 1.2, [PRESS]);
    expect([brute.dead, unrecalled(state).combo.step]).toEqual([true, 2]);
    const next = play(state, 0.3, [PRESS]);
    expect(ofType(next, 'Signal').find((s) => s.name === SWING_SIGNALS.swung)?.kind).toBe(COMBO_HITS[2]);
  });

  it('goes on to the end whatever the player presses meanwhile, and nothing hurts U-7 while it lasts', () => {
    const state = partsArena([{ kind: 'brute', x: 7, y: 5.5 }]);
    play(state, DT);
    const brute = breakDown(state, 0);
    play(state, DT, [PRESS]);
    play(state, 0.2, [{ type: 'walk', x: 1.5, y: 1.5 }]);
    hurtHero(state, 40, []);
    expect(state.hero.hp).toBe(state.hero.maxHp);
    play(state, 1);
    expect(brute.dead).toBe(true);
  });
});
