import { describe, expect, it } from 'vitest';
import { currentLevel, type Command, type SimEvent } from '../rules/state';
import { DT, ofType, OPEN_ROOM } from '../rules/testing';
import { unrecalledStep } from '../step';
import { arenaCommand } from './arena-switches';
import { empCooldownLeft, type EmpDelivery, EMP_SIGNALS, empMissiles } from './emp-cannon';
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

  it('bursts round a machine close by at once, with no missile', () => {
    const state = cannonArena([{ kind: 'dummy', x: 6.5, y: 5.5 }]);
    const [burst] = signals(play(state, DT, [FIRE]), EMP_SIGNALS.burst);
    expect([burst!.x, burst!.y]).toEqual([6.5, 5.5]);
    expect(empMissiles(state)).toEqual([]);
  });

  it('sends a missile after a machine further off, bursting round it once it gets there', () => {
    const state = cannonArena([{ kind: 'dummy', x: 11.5, y: 7.5 }]);
    const flight = Math.hypot(11.5 - 5.5, 7.5 - 5.5) / EMP_SETTINGS.speed;
    expect(signals(play(state, flight - 2 * DT, [FIRE]), EMP_SIGNALS.burst)).toEqual([]);
    expect(empMissiles(state)).toHaveLength(1);
    const bursts = signals(play(state, 4 * DT), EMP_SIGNALS.burst);
    expect(bursts).toHaveLength(1);
    expect(bursts[0]!.x).toBeCloseTo(11.5, 5);
    expect(bursts[0]!.y).toBeCloseTo(7.5, 5);
    expect(empMissiles(state)).toEqual([]);
  });

  it('follows the machine it was fired at as it moves', () => {
    const state = cannonArena([{ kind: 'dummy', x: 12.5, y: 5.5 }]);
    const [machine] = currentLevel(state).enemies;
    play(state, DT, [FIRE]);
    machine!.x = 12.5;
    machine!.y = 9.5;
    const [burst] = signals(play(state, 1), EMP_SIGNALS.burst);
    expect(burst!.x).toBeCloseTo(12.5, 5);
    expect(burst!.y).toBeCloseTo(9.5, 5);
  });

  it('with no machine in range, sends the missile straight ahead to burst at its set distance', () => {
    const state = cannonArena([{ kind: 'dummy', x: 5.5, y: 18.5 }]);
    expect(signals(play(state, DT, [FIRE]), EMP_SIGNALS.burst)).toEqual([]);
    const bursts = signals(play(state, 1), EMP_SIGNALS.burst);
    expect(bursts).toHaveLength(1);
    expect(bursts[0]!.x).toBeCloseTo(5.5 + EMP_SETTINGS.ahead, 5);
    expect(bursts[0]!.y).toBeCloseTo(5.5, 5);
  });

  it('bursts where the missile meets a wall in its way', () => {
    const rows = OPEN_ROOM.map((row, y) => (y === 5 ? `${row.slice(0, 8)}#${row.slice(9)}` : row));
    const state = wearing(partsArena([], rows), 'empCannon');
    const [burst] = signals(play(state, 1, [FIRE]), EMP_SIGNALS.burst);
    expect(burst!.x).toBeGreaterThan(7.5);
    expect(burst!.x).toBeLessThan(8);
    expect(burst!.y).toBeCloseTo(5.5, 5);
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

  it('fires on every press with no cooldown', () => {
    const state = cannonArena([]);
    state.rules.hero.parts!.empCannon = { ...EMP_SETTINGS, cooldown: 0 };
    expect(signals(play(state, DT, [FIRE]), EMP_SIGNALS.fired)).toHaveLength(1);
    expect(empCooldownLeft(state)).toBe(0);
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

  it('reaches no machine behind a wall from where it bursts', () => {
    const rows = OPEN_ROOM.map((row, y) => (y === 6 ? `${row.slice(0, 6)}###${row.slice(9)}` : row));
    const state = wearing(partsArena([{ kind: 'dummy', x: 7.5, y: 5.5 }, { kind: 'dummy', x: 7.5, y: 7.5 }], rows), 'empCannon');
    const [aimed, behind] = currentLevel(state).enemies;
    const damaged = ofType(play(state, 1, [FIRE]), 'EnemyDamaged');
    expect(damaged.map((d) => d.enemyId)).toEqual([aimed!.id]);
    expect(behind!.stunnedFor).toBe(0);
  });

  it('never hurts U-7', () => {
    const state = cannonArena([{ kind: 'dummy', x: 6.5, y: 5.5 }]);
    const events = play(state, 1, [FIRE]);
    expect(ofType(events, 'HeroHurt')).toEqual([]);
    expect(state.hero.hp).toBe(state.hero.maxHp);
  });

  it('stuns the machines in the burst, which neither move, turn nor attack until it wears off, and not those outside it', () => {
    const state = cannonArena([
      { kind: 'brute', x: 6.3, y: 5.5 },
      { kind: 'brute', x: 7.5, y: 6.7 },
      { kind: 'brute', x: 5.5, y: 12.5 },
    ]);
    const machines = currentLevel(state).enemies;
    for (const e of machines) {
      e.hunting = true;
      e.facingX = 0;
      e.facingY = -1;
    }
    state.rules.enemies.brute = { ...state.rules.enemies.brute!, speed: 2.4 };
    const [close, near, far] = machines;
    play(state, DT, [FIRE]);
    const where = (e: typeof close) => [e!.x, e!.y, e!.facingX, e!.facingY];
    const stood = [where(close), where(near)];
    const farFrom = where(far);
    const stunned = play(state, EMP_SETTINGS.stun - 2 * DT);
    expect([where(close), where(near)]).toEqual(stood);
    expect(ofType(stunned, 'HeroHurt')).toEqual([]);
    expect(where(far)).not.toEqual(farFrom);
    const after = play(state, 2);
    expect(where(near)).not.toEqual(stood[1]);
    expect(ofType(after, 'HeroHurt').length).toBeGreaterThan(0);
  });

  it('stuns nothing outside the burst, and never U-7', () => {
    const state = cannonArena([{ kind: 'brute', x: 6.5, y: 5.5 }, { kind: 'brute', x: 6.5, y: 12.5 }]);
    const [, far] = currentLevel(state).enemies;
    play(state, DT, [FIRE]);
    expect(far!.stunnedFor).toBe(0);
    expect(state.hero.move).toBe(null);
    const y = state.hero.y;
    play(state, 0.2, [{ type: 'walk', x: 3.5, y: 9.5 }]);
    expect(state.hero.y).toBeGreaterThan(y);
  });

  it('is readied again, its missiles taken out of the air, as the arena takes every part off', () => {
    const state = cannonArena([]);
    play(state, DT, [FIRE]);
    expect(empMissiles(state)).toHaveLength(1);
    arenaCommand(state, { type: 'takePartsOff' }, []);
    expect([empMissiles(state), empCooldownLeft(state)]).toEqual([[], 0]);
  });
});

describe('the EMP delivered by a seismic strike or a palm blast', () => {
  type Machines = Array<{ kind: string; x: number; y: number }>;

  /** Where the EMP bursts, fired by `delivery` among `machines` in `rows`: the cannon worn, or another way with nothing worn. */
  function burstsOf(delivery: EmpDelivery, machines: Machines, rows = OPEN_ROOM): number[][] {
    const state = partsArena(machines, rows);
    if (delivery === 'cannon') wearing(state, 'empCannon');
    else arenaCommand(state, { type: 'empDelivery', delivery }, []);
    return signals(play(state, 2, [FIRE]), EMP_SIGNALS.burst).map((b) => [b.x, b.y]);
  }

  it('needs no cannon, and bursts only once the fist strikes the floor', () => {
    const state = partsArena([{ kind: 'dummy', x: 6.5, y: 5.5 }]);
    arenaCommand(state, { type: 'empDelivery', delivery: 'seismic' }, []);
    const before = play(state, EMP_SETTINGS.seismic.windUp - 2 * DT, [FIRE]);
    expect(signals(before, EMP_SIGNALS.fired)).toHaveLength(1);
    expect(signals(before, EMP_SIGNALS.burst)).toEqual([]);
    const after = play(state, 3 * DT);
    expect(signals(after, EMP_SIGNALS.struck)).toHaveLength(1);
    expect(signals(after, EMP_SIGNALS.burst)).toHaveLength(1);
  });

  it('bursts where the missile does: round a machine close by, one further off, and ahead with none', () => {
    const cases: Machines[] = [[{ kind: 'dummy', x: 6.5, y: 5.5 }], [{ kind: 'dummy', x: 11.5, y: 7.5 }], [{ kind: 'dummy', x: 5.5, y: 18.5 }]];
    for (const machines of cases) {
      const missile = burstsOf('cannon', machines);
      expect(missile).toHaveLength(1);
      for (const delivery of ['seismic', 'palm'] as const) {
        const other = burstsOf(delivery, machines);
        expect(other).toHaveLength(1);
        expect(other[0]![0]).toBeCloseTo(missile[0]![0]!, 5);
        expect(other[0]![1]).toBeCloseTo(missile[0]![1]!, 5);
      }
    }
  });

  it('bursts where it meets a wall, as the missile does', () => {
    const rows = OPEN_ROOM.map((row, y) => (y === 5 ? `${row.slice(0, 8)}#${row.slice(9)}` : row));
    for (const delivery of ['seismic', 'palm'] as const) {
      const [[x, y]] = burstsOf(delivery, [], rows) as [[number, number]];
      expect(x).toBeGreaterThan(7.5);
      expect(x).toBeLessThan(8);
      expect(y).toBeCloseTo(5.5, 5);
    }
  });

  it('as a palm blast, flies its bolt at its own speed once it leaves the hand', () => {
    const state = partsArena([{ kind: 'dummy', x: 11.5, y: 7.5 }]);
    arenaCommand(state, { type: 'empDelivery', delivery: 'palm' }, []);
    const flight = EMP_SETTINGS.palm.windUp + Math.hypot(11.5 - 5.5, 7.5 - 5.5) / EMP_SETTINGS.palm.speed;
    expect(signals(play(state, flight - 2 * DT, [FIRE]), EMP_SIGNALS.burst)).toEqual([]);
    expect(signals(play(state, 4 * DT), EMP_SIGNALS.burst)).toHaveLength(1);
  });

  it('as a palm blast, needs no cannon and turns U-7 to face the machine it fires at', () => {
    const state = partsArena([{ kind: 'dummy', x: 5.5, y: 9.5 }]);
    arenaCommand(state, { type: 'empDelivery', delivery: 'palm' }, []);
    expect(signals(play(state, DT, [FIRE]), EMP_SIGNALS.fired)).toHaveLength(1);
    expect(state.hero.facingX).toBeCloseTo(0, 5);
    expect(state.hero.facingY).toBeCloseTo(1, 5);
  });

  it('stands U-7 still while it casts a palm blast, then walks it on the way the stick is still held', () => {
    const state = partsArena([{ kind: 'dummy', x: 5.5, y: 9.5 }]);
    arenaCommand(state, { type: 'empDelivery', delivery: 'palm' }, []);
    const east = { x: 1, y: 0 };
    const steered = (seconds: number, commands: Command[] = []) => {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        unrecalledStep(state, { commands: i === 0 ? commands : [], held: null, steer: east }, DT);
      }
    };
    steered(0.2);
    expect(state.hero.moving).toBe(true);
    const x = state.hero.x;
    const { windUp, followThrough } = EMP_SETTINGS.palm;
    steered(windUp + followThrough - DT, [FIRE]);
    expect([state.hero.x, state.hero.moving]).toEqual([x, false]);
    // Still facing the machine it fired at, rather than the way it's steered.
    const toMachine = Math.atan2(9.5 - state.hero.y, 5.5 - x);
    expect(Math.atan2(state.hero.facingY, state.hero.facingX)).toBeCloseTo(toMachine, 5);
    steered(0.2);
    expect(state.hero.x).toBeGreaterThan(x + 0.5);
    expect(state.hero.moving).toBe(true);
  });
});
