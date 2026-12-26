import { describe, expect, it } from 'vitest';
import { currentLevel, type Command, type SimEvent } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { EMP_SIGNALS } from './emp-cannon';
import { takeAllOff } from './parts';
import { EMP_SETTINGS, partsArena, play, wearing } from './parts-testing';

const FIRE: Command = { type: 'fireEmp' };

/** U-7 wearing the EMP cannon among these machines, which keep still unless told otherwise. */
const cannonArena = (enemies: Array<{ kind: string; x: number; y: number }>) => wearing(partsArena(enemies), 'empCannon');

const signals = (events: SimEvent[], name: string) => ofType(events, 'Signal').filter((s) => s.name === name);

describe('the EMP cannon', () => {
  it('fires only while U-7 wears it', () => {
    const state = cannonArena([{ kind: 'dummy', x: 7.5, y: 5.5 }]);
    takeAllOff(state);
    const events = play(state, 1, [FIRE]);
    expect(signals(events, EMP_SIGNALS.fired)).toEqual([]);
    expect(ofType(events, 'EnemyDamaged')).toEqual([]);
  });

  it('bursts round a machine close by', () => {
    const state = cannonArena([{ kind: 'dummy', x: 6.5, y: 5.5 }]);
    const [burst] = signals(play(state, DT, [FIRE]), EMP_SIGNALS.burst);
    expect([burst!.x, burst!.y]).toEqual([6.5, 5.5]);
  });

  it('bursts round a machine further off, within its range', () => {
    const state = cannonArena([{ kind: 'dummy', x: 11.5, y: 7.5 }]);
    const bursts = signals(play(state, 1, [FIRE]), EMP_SIGNALS.burst);
    expect(bursts).toHaveLength(1);
    expect(bursts[0]!.x).toBeCloseTo(11.5, 5);
    expect(bursts[0]!.y).toBeCloseTo(7.5, 5);
  });

  it('with no machine in range, bursts ahead of U-7 at its set distance', () => {
    const state = cannonArena([{ kind: 'dummy', x: 5.5, y: 18.5 }]);
    const bursts = signals(play(state, 1, [FIRE]), EMP_SIGNALS.burst);
    expect(bursts).toHaveLength(1);
    expect(bursts[0]!.x).toBeCloseTo(5.5 + EMP_SETTINGS.ahead, 5);
    expect(bursts[0]!.y).toBeCloseTo(5.5, 5);
  });

  it('waits out its cooldown before firing again', () => {
    const state = cannonArena([]);
    expect(signals(play(state, DT, [FIRE]), EMP_SIGNALS.fired)).toHaveLength(1);
    expect(signals(play(state, DT, [FIRE]), EMP_SIGNALS.fired)).toEqual([]);
    play(state, EMP_SETTINGS.cooldown - 3 * DT);
    expect(signals(play(state, DT, [FIRE]), EMP_SIGNALS.fired)).toEqual([]);
    play(state, 2 * DT);
    expect(signals(play(state, DT, [FIRE]), EMP_SIGNALS.fired)).toHaveLength(1);
  });

  it('damages every machine within the burst, and none outside it, by its power', () => {
    const state = cannonArena([
      { kind: 'dummy', x: 7.5, y: 5.5 },
      { kind: 'dummy', x: 7.5, y: 7.5 },
      { kind: 'dummy', x: 7.5, y: 11.5 },
    ]);
    const [aimed, beside, far] = currentLevel(state).enemies;
    const damaged = ofType(play(state, 1, [FIRE]), 'EnemyDamaged');
    // U-7's damage is always 10.
    expect(damaged.map((d) => [d.enemyId, d.amount])).toEqual([[aimed!.id, 10 * EMP_SETTINGS.power], [beside!.id, 10 * EMP_SETTINGS.power]]);
    expect(far!.hp).toBe(far!.maxHp);
  });

  it('never hurts U-7', () => {
    const state = cannonArena([{ kind: 'dummy', x: 6.5, y: 5.5 }]);
    const events = play(state, 1, [FIRE]);
    expect(ofType(events, 'HeroHurt')).toEqual([]);
    expect(state.hero.hp).toBe(state.hero.maxHp);
  });
});
