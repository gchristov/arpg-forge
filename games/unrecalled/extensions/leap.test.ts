import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { unrecalledStep } from '../step';
import { blowAt, striking, windingUp } from '../rules/moves/strike';
import { wieldsNow } from './hunters';
import { leapCooldown, leapPhase, leapSpot, LEAP_SIGNALS, scanOf, type LeapSettings } from './leap';

const DT = 1 / 60;
const LEAP = unrecalledContent().enemies.tracker!.brain!.leap as LeapSettings;
const SLASH = unrecalledContent().enemies.tracker!.damage;
/** Seconds from a tracker's first step facing U-7 at middle range to the step its scan locks on and it crouches. */
const LOCK = DT + LEAP.scan;

/** Plays Unrecalled's rules for `seconds`, calling `each` after every step. */
function play(state: GameState, seconds: number, each?: (events: SimEvent[]) => void): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const events = unrecalledStep(state, { commands: [], held: null }, DT);
    each?.(events);
    all.push(...events);
  }
  return all;
}

/** The practice arena with no crowds, U-7 at its start, unhurt by anything unless `hurtable`. */
function emptyArena(hurtable = false): GameState {
  const state = createGameState(unrecalledContent(), 1);
  const ls = currentLevel(state);
  ls.enemies.length = 0;
  ls.crowds.length = 0;
  if (!hurtable) state.hero.hp = state.hero.maxHp = 1e9;
  return state;
}

/** A tracker `ahead` tiles east of U-7, coming for it. */
function tracker(state: GameState, ahead: number): Enemy {
  const ls = currentLevel(state);
  const machine = makeEnemy(state, 'tracker', state.hero.x + ahead, state.hero.y, ls.enemyStrength);
  Object.assign(machine, { mode: 'chase', facingX: -1, facingY: 0 });
  ls.enemies.push(machine);
  return machine;
}

/** Puts U-7 at (`x`, `y`) at once. */
function moveHero(state: GameState, x: number, y: number): void {
  Object.assign(state.hero, { x, y, prevX: x, prevY: y, path: null });
}

/** Plays on step by step until `done`, for at most 5 seconds. */
function playUntil(state: GameState, done: () => boolean): void {
  for (let i = 0; i < 5 / DT && !done(); i++) play(state, DT);
  expect(done()).toBe(true);
}

/** Puts U-7 4.5 tiles from `machine`, on open floor in its sight, trying each way round. */
function keepAtMiddleRange(state: GameState, machine: Enemy): void {
  const { map } = currentLevel(state).level;
  for (let k = 0; k < 16; k++) {
    const turn = (k / 16) * Math.PI * 2;
    const x = machine.x + Math.cos(turn) * 4.5;
    const y = machine.y + Math.sin(turn) * 4.5;
    if (!isBlocked(map, x, y, 0.5) && hasLineOfSight(map, machine.x, machine.y, x, y, 0.5)) return moveHero(state, x, y);
  }
  throw new Error('no open floor 4.5 tiles round the tracker');
}

const signals = (events: SimEvent[], name: string) => events.filter((e) => e.type === 'Signal' && e.name === name);
const hurt = (events: SimEvent[]) => events.filter((e) => e.type === 'HeroHurt');

describe('the tracker\'s leap', () => {
  it('leaps at U-7 from middle range, scanning it first, then crouching, marking where U-7 stands', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    const { x, y } = state.hero;
    expect(signals(play(state, DT), LEAP_SIGNALS.crouched)).toEqual([]);
    expect(scanOf(machine)).toEqual({ progress: expect.closeTo(DT / LEAP.scan, 5), x, y });
    expect(leapPhase(machine)).toBeNull();
    const events = play(state, LEAP.scan);
    expect(scanOf(machine)).toBeNull();
    expect(leapPhase(machine)).toBe('crouch');
    expect(signals(events, LEAP_SIGNALS.crouched)).toEqual([
      expect.objectContaining({ x, y, radius: LEAP.radius, seconds: LEAP.windUp, actorId: machine.id }),
    ]);
    expect(LEAP.minRange).toBeGreaterThanOrEqual(2);
    expect(LEAP.maxRange).toBeLessThanOrEqual(7.5);
  });

  it('turns to face U-7 on the spot before it crouches, and leaves the floor only facing where it lands', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    Object.assign(machine, { facingX: 0, facingY: 1 });
    const from = { x: machine.x, y: machine.y };
    expect(signals(play(state, DT), LEAP_SIGNALS.crouched)).toEqual([]);
    expect([machine.x, machine.y]).toEqual([from.x, from.y]);
    let leapt: SimEvent | undefined;
    let aim = 0;
    play(state, 4, (events) => {
      const event = signals(events, LEAP_SIGNALS.leapt)[0];
      if (!event || leapt) return;
      leapt = event;
      const spot = leapSpot(machine)!;
      const d = Math.hypot(spot.x - machine.x, spot.y - machine.y);
      aim = ((spot.x - machine.x) * machine.facingX + (spot.y - machine.y) * machine.facingY) / (d * Math.hypot(machine.facingX, machine.facingY));
    });
    expect(leapt).toBeDefined();
    expect(aim).toBeGreaterThanOrEqual(Math.cos(Math.PI / 18) - 1e-6);
  });

  it('stops walking as it crouches, coming on from further off, so its crouch plays out', () => {
    const state = emptyArena();
    const machine = tracker(state, LEAP.maxRange + 1.5);
    let crouching = false;
    playUntil(state, () => {
      crouching = leapPhase(machine) === 'crouch';
      return crouching;
    });
    expect(machine.moving).toBe(false);
    play(state, LEAP.windUp / 2);
    expect([leapPhase(machine), machine.moving]).toEqual(['crouch', false]);
  });

  it('walks in rather than leaping from too near or too far', () => {
    for (const [ahead, seconds] of [[1.2, 0.5], [LEAP.minRange - 0.3, 0.5], [LEAP.maxRange + 0.6, DT]] as const) {
      const state = emptyArena();
      const machine = tracker(state, ahead);
      let scanned = false;
      const events = play(state, seconds, () => (scanned ||= scanOf(machine) !== null));
      expect(scanned, `${ahead} tiles`).toBe(false);
      expect(signals(events, LEAP_SIGNALS.crouched), `${ahead} tiles`).toEqual([]);
      expect(leapPhase(machine)).toBeNull();
    }
  });

  it('goes from its aim through its scan, crouch, flight and recovery as one movement, each in full', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    Object.assign(machine, { facingX: 0, facingY: 1 });
    const moves: { name: string; startedAt: number }[] = [];
    play(state, 4, () => {
      if (moves.at(-1)?.startedAt !== machine.move.startedAt) moves.push({ name: machine.move.name, startedAt: machine.move.startedAt });
    });
    const names = moves.map((m) => m.name);
    const from = names.indexOf('scan');
    expect(names.slice(from - 1, from + 5)).toEqual(['aim', 'scan', 'crouch', 'flight', 'recover', names[from + 4]]);
    const lasted = (k: number) => moves[from + k + 1]!.startedAt - moves[from + k]!.startedAt;
    expect(lasted(0)).toBeCloseTo(LEAP.scan, 5);
    expect(lasted(1)).toBeCloseTo(LEAP.windUp, 5);
    expect(lasted(2)).toBeCloseTo(LEAP.flight, 5);
    expect(lasted(3)).toBeCloseTo(LEAP.recover, 5);
  });

  it('locks on where U-7 stands at the end of its scan, marking it then, however U-7 moved during the scan', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    const { x, y } = state.hero;
    play(state, DT);
    moveHero(state, x, y + 0.6);
    play(state, LEAP.scan / 2);
    moveHero(state, x, y + 1.2);
    let marked: SimEvent[] = [];
    let markedAt = -1;
    const events = play(state, LEAP.scan / 2 + DT, (step) => {
      if (markedAt < 0 && signals(step, LEAP_SIGNALS.crouched).length) [marked, markedAt] = [signals(step, LEAP_SIGNALS.crouched), state.time];
    });
    expect(marked).toEqual([expect.objectContaining({ x, y: y + 1.2 })]);
    expect(markedAt).toBeCloseTo(LOCK, 5);
    expect(leapSpot(machine)).toEqual({ x, y: y + 1.2 });
    expect(signals(events, LEAP_SIGNALS.crouched)).toHaveLength(1);
  });

  it('lands where U-7 stood at the lock, however U-7 moves after', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    const { x, y } = state.hero;
    play(state, LOCK);
    moveHero(state, x, y + 3);
    const events = play(state, LEAP.windUp + LEAP.flight);
    const [landed] = signals(events, LEAP_SIGNALS.landed);
    expect(landed).toEqual(expect.objectContaining({ x, y }));
    expect(dist(machine.x, machine.y, x, y)).toBeLessThan(0.05);
    expect(leapPhase(machine)).toBe('recover');
  });

  it('leaves the floor after its wind-up and lands after its flight', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    const times: Record<string, number> = {};
    play(state, 2, (events) => {
      for (const e of events) if (e.type === 'Signal' && e.actorId === machine.id) times[e.name] ??= state.time;
    });
    expect(times[LEAP_SIGNALS.crouched]!).toBeCloseTo(LOCK, 5);
    expect(times[LEAP_SIGNALS.leapt]! - times[LEAP_SIGNALS.crouched]!).toBeCloseTo(LEAP.windUp, 1);
    expect(times[LEAP_SIGNALS.landed]! - times[LEAP_SIGNALS.leapt]!).toBeCloseTo(LEAP.flight, 1);
  });

  it('hurts U-7 standing in the mark, harder than a slash', () => {
    const state = emptyArena(true);
    tracker(state, 4.5);
    const events = play(state, LOCK + LEAP.windUp + LEAP.flight);
    expect(hurt(events)).toHaveLength(1);
    expect(state.hero.maxHp - state.hero.hp).toBeGreaterThan(SLASH[1]);
    expect(LEAP.radius).toBeGreaterThanOrEqual(1.2);
    expect(LEAP.radius).toBeLessThanOrEqual(1.4);
  });

  it('hurts U-7 stepped within the radius, not only on the spot', () => {
    const state = emptyArena(true);
    tracker(state, 4.5);
    const { x, y } = state.hero;
    play(state, LOCK);
    moveHero(state, x, y + LEAP.radius * 0.8);
    const events = play(state, LEAP.windUp + LEAP.flight);
    expect(hurt(events)).toHaveLength(1);
  });

  it('misses U-7 stepping out of the mark as it crouches', () => {
    const state = emptyArena(true);
    const machine = tracker(state, 4.5);
    const { x, y } = state.hero;
    play(state, LOCK);
    moveHero(state, x, y + LEAP.radius + 0.5);
    const events = play(state, LEAP.windUp + LEAP.flight);
    expect(signals(events, LEAP_SIGNALS.landed)).toHaveLength(1);
    expect(hurt(events)).toEqual([]);
    expect(state.hero.hp).toBe(state.hero.maxHp);
    expect(leapPhase(machine)).toBe('recover');
  });

  it('hurts U-7\'s ally in the mark as well', () => {
    const state = emptyArena();
    tracker(state, 4.5);
    const { x, y } = state.hero;
    const ally = makeEnemy(state, 'crawler', x - 0.3, y + 0.5, 1);
    Object.assign(ally, { ally: true, mode: 'chase', stunnedFor: 10 });
    currentLevel(state).allies.push(ally);
    play(state, LOCK + LEAP.windUp + LEAP.flight);
    expect(ally.hp).toBeLessThan(ally.maxHp);
  });

  it('stands open for its recovery after landing, then fights on', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    play(state, LOCK + LEAP.windUp + LEAP.flight);
    expect(leapPhase(machine)).toBe('recover');
    play(state, LEAP.recover - 0.1);
    expect(leapPhase(machine)).toBe('recover');
    expect(windingUp(machine)).toBe(false);
    play(state, 0.2);
    expect(leapPhase(machine)).toBeNull();
    play(state, 0.1);
    // U-7 is right by it: the slashes follow.
    expect(windingUp(machine)).toBe(true);
  });

  it('waits its cooldown after landing before leaping again', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    let landed = -1;
    let again = -1;
    play(state, LEAP.cooldown + 3, (events) => {
      if (landed < 0 && signals(events, LEAP_SIGNALS.landed).length) landed = state.time;
      if (landed >= 0 && scanOf(machine) && again < 0) again = state.time;
      // From its landing on, U-7 keeps to middle range, in its sight, so the move it picks as its recovery ends is no slash.
      if (landed >= 0 && !scanOf(machine) && leapPhase(machine) !== 'crouch' && leapPhase(machine) !== 'flight') keepAtMiddleRange(state, machine);
    });
    expect(again - landed).toBeGreaterThanOrEqual(LEAP.cooldown - DT);
    expect(again - landed).toBeLessThan(LEAP.cooldown + 0.1);
    expect(LEAP.cooldown).toBeGreaterThanOrEqual(3);
    expect(LEAP.cooldown).toBeLessThanOrEqual(4.5);
  });

  it('breaks its scan off when stunned, marking nothing and leaping no more until its cooldown is over', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    play(state, LEAP.scan / 2);
    machine.stunnedFor = 0.3;
    const events = play(state, DT);
    expect(scanOf(machine)).toBeNull();
    expect(leapCooldown(machine)).toBeGreaterThan(LEAP.cooldown - 0.1);
    expect(signals(events, LEAP_SIGNALS.broken)).toEqual([]);
    const after = play(state, 1);
    expect(signals(after, LEAP_SIGNALS.crouched)).toEqual([]);
    expect(leapPhase(machine)).toBeNull();
  });

  it('breaks its crouch off when stunned, leaping no more until its cooldown is over', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    play(state, LOCK);
    machine.stunnedFor = 0.3;
    const events = play(state, DT);
    expect(signals(events, LEAP_SIGNALS.broken)).toHaveLength(1);
    expect(leapPhase(machine)).toBeNull();
    expect(leapCooldown(machine)).toBeGreaterThan(LEAP.cooldown - 0.1);
  });

  it('always crouches its full length before it leaves the floor, whatever U-7 does meanwhile', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    const crouches: number[] = [];
    let crouchedAt = -1;
    play(state, 20, () => {
      if (machine.move.name === 'crouch' && crouchedAt < 0) crouchedAt = machine.move.startedAt;
      if (machine.move.name !== 'crouch' && crouchedAt >= 0) {
        expect(machine.move.name).toBe('flight');
        crouches.push(machine.move.startedAt - crouchedAt);
        crouchedAt = -1;
      }
      // U-7 keeps to middle range, stepping round it even as it crouches.
      if (leapPhase(machine) !== 'flight') keepAtMiddleRange(state, machine);
    });
    expect(crouches.length).toBeGreaterThanOrEqual(3);
    for (const seconds of crouches) expect(seconds).toBeGreaterThanOrEqual(LEAP.windUp - 1e-6);
  });

  it('holds its crouch past its length until it faces the spot, if knocked off its aim', () => {
    const state = emptyArena();
    const machine = tracker(state, 4.5);
    play(state, LOCK);
    expect(machine.move.name).toBe('crouch');
    // Turned right round, further than it comes back round in its crouch's length.
    Object.assign(machine, { facingX: 1, facingY: 0 });
    play(state, LEAP.windUp);
    expect(machine.move.name).toBe('crouch');
    playUntil(state, () => machine.move.name === 'flight');
    expect(machine.move.name).toBe('flight');
  });

  it('is the same leap from the same seed', () => {
    const run = () => {
      const state = emptyArena(true);
      tracker(state, 4.5);
      play(state, 6);
      return state.hero.hp;
    };
    expect(run()).toBe(run());
  });
});

describe('a hunter\'s blade', () => {
  it('stays away while it stalks, comes out for its leap and goes away as it recovers', () => {
    const state = emptyArena();
    const machine = tracker(state, LEAP.maxRange + 0.6);
    play(state, 0.2);
    expect(machine.moving).toBe(true);
    expect(wieldsNow(machine)).toBe(false);
    for (const phase of ['crouch', 'flight', 'recover'] as const) {
      playUntil(state, () => leapPhase(machine) === phase);
      expect(wieldsNow(machine), phase).toBe(phase !== 'recover');
    }
  });

  it('is out through a run of slashes and away in the pause after it', () => {
    const state = emptyArena();
    const machine = tracker(state, 1.2);
    const out: boolean[] = [];
    const pausing: boolean[] = [];
    play(state, 3, () => {
      const attacking = striking(machine);
      if (attacking) out.push(wieldsNow(machine));
      // In its pause after a run: no blow wound up or swinging, and the next not due yet.
      if (!attacking && machine.attackCooldown > 0.5) pausing.push(wieldsNow(machine));
    });
    expect(out.length).toBeGreaterThan(0);
    expect(out.every(Boolean)).toBe(true);
    expect(pausing.length).toBeGreaterThan(0);
    expect(pausing.some(Boolean)).toBe(false);
  });

  it('lands each cut as far into its move as `blowAt` says, for its swish to sweep round the blow, and has none out of a cut', () => {
    const state = emptyArena();
    const machine = tracker(state, 1.2);
    const landed: { seconds: number; due: number }[] = [];
    play(state, 3, (events) => {
      if (!striking(machine)) {
        expect(blowAt(machine)).toBe(-1);
        return;
      }
      if (events.some((e) => e.type === 'Swung' && e.actorId === machine.id)) landed.push({ seconds: machine.move.seconds, due: blowAt(machine) });
    });
    expect(landed.length).toBeGreaterThan(1);
    for (const { seconds, due } of landed) expect(seconds).toBeCloseTo(due, 1);
  });
});
