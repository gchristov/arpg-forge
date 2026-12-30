import { describe, expect, it } from 'vitest';
import { currentLevel, type Command, type SimEvent } from '../rules/state';
import { DT, ofType, OPEN_ROOM } from '../rules/testing';
import { unrecalledStep } from '../step';
import { arenaCommand } from './arena-switches';
import { castingPalmBlast, PALM_BLAST_SIGNALS, palmBolts } from './palm-blast';
import { takeAllOff } from './parts';
import { PALM_BLAST_SETTINGS, partsArena, play, wearing } from './parts-testing';

const CAST: Command = { type: 'palmBlast' };
const { windUp, followThrough, speed } = PALM_BLAST_SETTINGS;

type Machines = Array<{ kind: string; x: number; y: number }>;

/** U-7 wearing the palm blast among these machines, which keep still unless told otherwise, in `rows`. */
const blastArena = (enemies: Machines, rows = OPEN_ROOM) => wearing(partsArena(enemies, rows), 'palmBlast');

const signals = (events: SimEvent[], name: string) => ofType(events, 'Signal').filter((s) => s.name === name);

/** Where the palm blast cast among `machines` in `rows` bursts. */
const burstsOf = (machines: Machines, rows = OPEN_ROOM): number[][] =>
  signals(play(blastArena(machines, rows), 2, [CAST]), PALM_BLAST_SIGNALS.burst).map((b) => [b.x, b.y]);

describe('the palm blast', () => {
  it('casts only while U-7 wears it', () => {
    const state = blastArena([{ kind: 'dummy', x: 7.5, y: 5.5 }]);
    takeAllOff(state);
    const events = play(state, 2, [CAST]);
    expect(signals(events, PALM_BLAST_SIGNALS.cast)).toEqual([]);
    expect(ofType(events, 'EnemyDamaged')).toEqual([]);
  });

  it('bursts round a machine close by as the bolt leaves the hand', () => {
    const state = blastArena([{ kind: 'dummy', x: 6.5, y: 5.5 }]);
    expect(signals(play(state, windUp - 2 * DT, [CAST]), PALM_BLAST_SIGNALS.burst)).toEqual([]);
    const [burst] = signals(play(state, 3 * DT), PALM_BLAST_SIGNALS.burst);
    expect([burst!.x, burst!.y]).toEqual([6.5, 5.5]);
    expect(palmBolts(state)).toEqual([]);
  });

  it('sends its bolt after a machine further off once it leaves the hand, bursting round it once it gets there', () => {
    const state = blastArena([{ kind: 'dummy', x: 11.5, y: 7.5 }]);
    const flight = windUp + Math.hypot(11.5 - 5.5, 7.5 - 5.5) / speed;
    expect(signals(play(state, flight - 2 * DT, [CAST]), PALM_BLAST_SIGNALS.burst)).toEqual([]);
    expect(palmBolts(state)).toHaveLength(1);
    const bursts = signals(play(state, 4 * DT), PALM_BLAST_SIGNALS.burst);
    expect(bursts).toHaveLength(1);
    expect(bursts[0]!.x).toBeCloseTo(11.5, 5);
    expect(bursts[0]!.y).toBeCloseTo(7.5, 5);
    expect(palmBolts(state)).toEqual([]);
  });

  it('follows the machine it was cast at as it moves', () => {
    const state = blastArena([{ kind: 'dummy', x: 12.5, y: 5.5 }]);
    const [machine] = currentLevel(state).enemies;
    play(state, DT, [CAST]);
    machine!.x = 12.5;
    machine!.y = 9.5;
    const [burst] = signals(play(state, 2), PALM_BLAST_SIGNALS.burst);
    expect(burst!.x).toBeCloseTo(12.5, 5);
    expect(burst!.y).toBeCloseTo(9.5, 5);
  });

  it('with no machine in range, sends its bolt straight ahead to burst at its set distance', () => {
    const [[x, y], ...more] = burstsOf([{ kind: 'dummy', x: 5.5, y: 18.5 }]) as [[number, number]];
    expect(more).toEqual([]);
    expect(x).toBeCloseTo(5.5 + PALM_BLAST_SETTINGS.ahead, 5);
    expect(y).toBeCloseTo(5.5, 5);
  });

  it('aimed at a ground point, flies there and bursts there, passing up the machine it would aim at', () => {
    const state = blastArena([{ kind: 'dummy', x: 7.5, y: 5.5 }]);
    const [burst, ...more] = signals(play(state, 2, [{ type: 'palmBlast', at: { x: 5.5, y: 9.5 } }]), PALM_BLAST_SIGNALS.burst);
    expect(more).toEqual([]);
    expect(burst!.x).toBeCloseTo(5.5, 5);
    expect(burst!.y).toBeCloseTo(9.5, 5);
  });

  it('aimed at a ground point beyond its range, bursts at its range on the way there', () => {
    const state = blastArena([]);
    const [burst] = signals(play(state, 3, [{ type: 'palmBlast', at: { x: 5.5, y: 25.5 } }]), PALM_BLAST_SIGNALS.burst);
    expect(burst!.x).toBeCloseTo(5.5, 5);
    expect(burst!.y).toBeCloseTo(5.5 + PALM_BLAST_SETTINGS.range, 5);
  });

  it('bursts where its bolt meets a wall in its way', () => {
    const rows = OPEN_ROOM.map((row, y) => (y === 5 ? `${row.slice(0, 8)}#${row.slice(9)}` : row));
    const [[x, y]] = burstsOf([], rows) as [[number, number]];
    expect(x).toBeGreaterThan(7.5);
    expect(x).toBeLessThan(8);
    expect(y).toBeCloseTo(5.5, 5);
  });

  it('turns U-7 to face the machine it casts at', () => {
    const state = blastArena([{ kind: 'dummy', x: 5.5, y: 9.5 }]);
    expect(signals(play(state, DT, [CAST]), PALM_BLAST_SIGNALS.cast)).toHaveLength(1);
    expect(state.hero.facingX).toBeCloseTo(0, 5);
    expect(state.hero.facingY).toBeCloseTo(1, 5);
  });

  it('stands U-7 still while it casts, then walks it on the way the stick is still held', () => {
    const state = blastArena([{ kind: 'dummy', x: 5.5, y: 9.5 }]);
    const east = { x: 1, y: 0 };
    const steered = (seconds: number, commands: Command[] = []) => {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        unrecalledStep(state, { commands: i === 0 ? commands : [], held: null, steer: east }, DT);
      }
    };
    steered(0.2);
    expect(state.hero.moving).toBe(true);
    const x = state.hero.x;
    steered(windUp + followThrough - DT, [CAST]);
    expect([state.hero.x, state.hero.moving]).toEqual([x, false]);
    // Still facing the machine it cast at, rather than the way it's steered.
    const toMachine = Math.atan2(9.5 - state.hero.y, 5.5 - x);
    expect(Math.atan2(state.hero.facingY, state.hero.facingX)).toBeCloseTo(toMachine, 5);
    steered(0.2);
    expect(state.hero.x).toBeGreaterThan(x + 0.5);
    expect(state.hero.moving).toBe(true);
  });

  it('casts once for a double tap, and again as soon as the cast is over, with no cooldown', () => {
    const state = blastArena([]);
    expect(signals(play(state, DT, [CAST]), PALM_BLAST_SIGNALS.cast)).toHaveLength(1);
    expect(signals(play(state, DT, [CAST]), PALM_BLAST_SIGNALS.cast)).toEqual([]);
    play(state, windUp + followThrough);
    expect(castingPalmBlast(state)).toBe(false);
    expect(signals(play(state, DT, [CAST]), PALM_BLAST_SIGNALS.cast)).toHaveLength(1);
  });

  it('damages every machine within the burst, and none outside it, by its power', () => {
    const state = blastArena([
      { kind: 'dummy', x: 7.5, y: 5.5 },
      { kind: 'dummy', x: 7.5, y: 7.5 },
      { kind: 'dummy', x: 7.5, y: 11.5 },
    ]);
    const [aimed, beside, far] = currentLevel(state).enemies;
    const damaged = ofType(play(state, 2, [CAST]), 'EnemyDamaged');
    // U-7's damage is always 10.
    const power = 10 * PALM_BLAST_SETTINGS.power;
    expect(damaged.map((d) => [d.enemyId, d.amount])).toEqual([[aimed!.id, power], [beside!.id, power]]);
    expect(far!.hp).toBe(far!.maxHp);
  });

  it('reaches no machine behind a wall from where it bursts', () => {
    const rows = OPEN_ROOM.map((row, y) => (y === 6 ? `${row.slice(0, 6)}###${row.slice(9)}` : row));
    const state = blastArena([{ kind: 'dummy', x: 7.5, y: 5.5 }, { kind: 'dummy', x: 7.5, y: 7.5 }], rows);
    const [aimed, behind] = currentLevel(state).enemies;
    const damaged = ofType(play(state, 2, [CAST]), 'EnemyDamaged');
    expect(damaged.map((d) => d.enemyId)).toEqual([aimed!.id]);
    expect(behind!.stunnedFor).toBe(0);
  });

  it('never hurts U-7', () => {
    const state = blastArena([{ kind: 'dummy', x: 6.5, y: 5.5 }]);
    const events = play(state, 2, [CAST]);
    expect(ofType(events, 'HeroHurt')).toEqual([]);
    expect(state.hero.hp).toBe(state.hero.maxHp);
  });

  it('stuns the machines in the burst, which neither move, turn nor attack until it wears off, and not those outside it', () => {
    const state = blastArena([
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
    const bursts = signals(play(state, windUp + DT, [CAST]), PALM_BLAST_SIGNALS.burst);
    expect(bursts).toHaveLength(1);
    const where = (e: typeof close) => [e!.x, e!.y, e!.facingX, e!.facingY];
    const stood = [where(close), where(near)];
    const farFrom = where(far);
    const stunned = play(state, PALM_BLAST_SETTINGS.stun - 2 * DT);
    expect([where(close), where(near)]).toEqual(stood);
    expect(ofType(stunned, 'HeroHurt')).toEqual([]);
    expect(where(far)).not.toEqual(farFrom);
    const after = play(state, 2);
    expect(where(near)).not.toEqual(stood[1]);
    expect(ofType(after, 'HeroHurt').length).toBeGreaterThan(0);
  });

  it('has its bolts taken out of the air and its cast ended as the arena takes every part off', () => {
    const state = blastArena([]);
    play(state, DT, [CAST]);
    expect(palmBolts(state)).toHaveLength(1);
    arenaCommand(state, { type: 'takePartsOff' }, []);
    expect([palmBolts(state), castingPalmBlast(state)]).toEqual([[], false]);
  });
});
