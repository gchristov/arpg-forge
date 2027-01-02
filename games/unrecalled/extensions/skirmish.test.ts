import { describe, expect, it } from 'vitest';
import type { EnemyType } from '../rules/content';
import { CHARGE_MOVES, CHARGE_SIGNALS, chargeCooldown, chargeLine, chargePhase, type ChargeSettings } from '../rules/moves/line-charge';
import { HOP_MOVE, HOP_SIGNAL, hopCooldown, hopping, type HopSettings } from '../rules/moves/hop-back';
import { SHOVE, SHOVE_MOVE } from '../rules/shove';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, OPEN_ROOM, run, TEST_ENEMIES, TEST_HERO, withBehaviours } from '../rules/testing';
import { burnsThrusters, SKIRMISH, SKIRMISH_BRAIN, type SkirmishSettings } from './skirmish';

const CHARGE: ChargeSettings = {
  minRange: 3, maxRange: 7, windUp: 0.6, speed: 6, overshoot: 1.5, skid: 0, damage: [15, 15], knockBack: 1, recover: 0.8, cooldown: 5,
};
const PULL_BACK: HopSettings = { near: 2, distance: 3, seconds: 0.35, cooldown: 4 };

/** A skirmisher in round numbers: it walks at 2 tiles a second and punches for 5 once in reach. */
const CHARGER: EnemyType = {
  ...TEST_ENEMIES.brute!, hp: 100, damage: [5, 5], speed: 2, range: 0.5, aggro: 10, windUp: 0.3, cooldown: 1, steady: true,
  brain: { [SKIRMISH]: { charge: { ...CHARGE }, pullBack: { ...PULL_BACK } } satisfies SkirmishSettings },
};

/**
 * U-7 at (`x`, 10.5) in a room open unless `rows` say otherwise, hard to kill, and a skirmisher `ahead` tiles east of
 * it, chasing it and facing it.
 */
function skirmish(ahead: number, rows = OPEN_ROOM, x = 5.5): { state: GameState; machine: Enemy } {
  const state = withBehaviours(
    arena(rows, { x, y: 10.5 }, [], 1, { ...TEST_HERO, health: 1e6, moves: { [SHOVE_MOVE]: { seconds: 0.25 } } }),
    { brains: { [SKIRMISH]: SKIRMISH_BRAIN }, heroMoves: { [SHOVE_MOVE]: SHOVE } },
  );
  state.rules.enemies = { charger: structuredClone(CHARGER) };
  const ls = currentLevel(state);
  const machine = makeEnemy(state, 'charger', x + ahead, 10.5, ls.enemyStrength);
  Object.assign(machine, { mode: 'chase', attackCooldown: 0, facingX: -1, facingY: 0 });
  ls.enemies.push(machine);
  return { state, machine };
}

/** Plays on step by step until `done`, for at most 5 seconds, returning every event. */
function playUntil(state: GameState, done: () => boolean): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < 5 / DT && !done(); i++) events.push(...run(state, DT));
  expect(done()).toBe(true);
  return events;
}

const signals = (events: SimEvent[], name: string) => events.filter((e) => e.type === 'Signal' && e.name === name);
const hurt = (events: SimEvent[]) => events.filter((e) => e.type === 'HeroHurt');
const moveHero = (state: GameState, x: number, y: number) => Object.assign(state.hero, { x, y, prevX: x, prevY: y, path: null });

describe('a skirmisher\'s charge', () => {
  it('lines up from middle range and winds up, its line fixed as it starts: from it through where U-7 stood and on past', () => {
    const { state, machine } = skirmish(5);
    const { x, y } = state.hero;
    const events = run(state, DT);
    expect(chargePhase(machine)).toBe('windUp');
    const line = chargeLine(machine)!;
    expect([line.fromX, line.fromY]).toEqual([10.5, 10.5]);
    expect(line.toX).toBeCloseTo(x - CHARGE.overshoot, 5);
    expect(line.toY).toBeCloseTo(y, 5);
    expect(signals(events, CHARGE_SIGNALS.locked)).toEqual([
      expect.objectContaining({ actorId: machine.id, seconds: CHARGE.windUp, dirX: -1, dirY: 0 }),
    ]);
    // U-7 walking off changes nothing of the line.
    moveHero(state, x, y - 2);
    run(state, CHARGE.windUp / 2);
    expect(chargeLine(machine)).toEqual(expect.objectContaining({ toX: line.toX, toY: line.toY }));
  });

  it('turns on the spot to face U-7 first, winding up only once it does', () => {
    const { state, machine } = skirmish(5);
    Object.assign(machine, { facingX: 0, facingY: 1 });
    run(state, DT);
    expect(machine.move.type).toBe(CHARGE_MOVES.aim);
    playUntil(state, () => chargePhase(machine) === 'windUp');
    expect(machine.facingX / Math.hypot(machine.facingX, machine.facingY)).toBeLessThan(-0.98);
  });

  it('charges only from middle range, not from close by or far off', () => {
    for (const ahead of [2.5, 7.5]) {
      const { state, machine } = skirmish(ahead);
      run(state, DT);
      expect(chargePhase(machine)).toBeNull();
      expect(machine.move.type).not.toBe(CHARGE_MOVES.aim);
    }
  });

  it('blasts along its line at its speed once wound up, hurting U-7 in its path once and knocking it back along the line', () => {
    const { state, machine } = skirmish(5);
    const heroX = state.hero.x;
    let events = run(state, DT + CHARGE.windUp);
    expect(chargePhase(machine)).toBe('charge');
    expect(signals(events, CHARGE_SIGNALS.started)).toHaveLength(1);
    const from = machine.x;
    run(state, 0.1);
    expect(from - machine.x).toBeCloseTo(CHARGE.speed * 0.1, 1);
    events = playUntil(state, () => chargePhase(machine) === 'recover');
    expect(hurt(events)).toEqual([expect.objectContaining({ amount: 15 })]);
    expect(signals(events, CHARGE_SIGNALS.struck)).toHaveLength(1);
    // Thrown back the way the charge went, west, about as far as its knock-back.
    run(state, 0.3);
    expect(heroX - state.hero.x).toBeGreaterThan(CHARGE.knockBack * 0.8);
    expect(machine.x).toBeCloseTo(heroX - CHARGE.overshoot, 1);
  });

  it('misses U-7 stepping aside during the wind-up, running on along its line past where U-7 stood', () => {
    const { state, machine } = skirmish(5);
    const { x, y } = state.hero;
    run(state, DT);
    moveHero(state, x, y - 1.5);
    const events = playUntil(state, () => chargePhase(machine) === 'recover');
    expect(hurt(events)).toEqual([]);
    expect(machine.y).toBeCloseTo(y, 5);
    expect(machine.x).toBeCloseTo(x - CHARGE.overshoot, 1);
  });

  it('stops short of a wall across its line, its charge over there', () => {
    const rows = OPEN_ROOM.map((row) => `${row.slice(0, 3)}#${row.slice(4)}`);
    const { state, machine } = skirmish(5, rows, 5.5);
    const { y } = state.hero;
    run(state, DT);
    // U-7 steps aside, so only the wall stops it: its line runs on to 4.0, into the wall at 3 to 4.
    moveHero(state, state.hero.x, y - 2);
    const events = playUntil(state, () => chargePhase(machine) === 'recover');
    expect(signals(events, CHARGE_SIGNALS.stopped)).toHaveLength(1);
    expect(machine.x).toBeGreaterThanOrEqual(4 + machine.r - 1e-6);
    expect(machine.x).toBeLessThan(4 + machine.r + CHARGE.speed * DT + 1e-6);
  });

  it('stands still, open, for its recovery, then turns back to fight on', () => {
    const { state, machine } = skirmish(5);
    playUntil(state, () => chargePhase(machine) === 'recover');
    const at = { x: machine.x, y: machine.y };
    const events = run(state, CHARGE.recover - 2 * DT);
    expect(chargePhase(machine)).toBe('recover');
    expect({ x: machine.x, y: machine.y }).toEqual(at);
    expect(events.filter((e) => e.type === 'Swung' || e.type === 'HeroHurt')).toEqual([]);
    run(state, 3 * DT);
    expect(chargePhase(machine)).toBeNull();
  });

  it('waits its cooldown from one lock to the next', () => {
    const { state } = skirmish(5);
    const locks: number[] = [];
    for (let i = 0; i < (3 * CHARGE.cooldown) / DT; i++) {
      if (signals(run(state, DT), CHARGE_SIGNALS.locked).length > 0) locks.push(state.time);
    }
    expect(locks.length).toBeGreaterThanOrEqual(2);
    for (let k = 1; k < locks.length; k++) expect(locks[k]! - locks[k - 1]!).toBeGreaterThanOrEqual(CHARGE.cooldown - 1e-6);
  });

  it('is broken off by a stun while winding up, with its full wait before the next, but nothing stops it once it charges', () => {
    const { state, machine } = skirmish(5);
    run(state, DT + CHARGE.windUp / 2);
    machine.stunnedFor = 0.5;
    const events = run(state, DT);
    expect(signals(events, CHARGE_SIGNALS.broken)).toHaveLength(1);
    expect(chargePhase(machine)).toBeNull();
    expect(chargeCooldown(machine)).toBeCloseTo(CHARGE.cooldown, 5);

    const again = skirmish(5);
    run(again.state, DT + CHARGE.windUp + 0.05);
    expect(chargePhase(again.machine)).toBe('charge');
    again.machine.stunnedFor = 0.5;
    run(again.state, DT);
    expect(chargePhase(again.machine)).toBe('charge');
  });
});

describe('a skirmisher\'s pull-back', () => {
  it('hops straight back from U-7 come within its reach, quickly, about its distance, facing U-7', () => {
    const { state, machine } = skirmish(1.5);
    const from = machine.x;
    const events = run(state, DT);
    expect(hopping(machine)).toBe(true);
    expect(signals(events, HOP_SIGNAL)).toEqual([expect.objectContaining({ dirX: 1, dirY: 0, seconds: PULL_BACK.seconds })]);
    playUntil(state, () => !hopping(machine));
    expect(machine.x - from).toBeCloseTo(PULL_BACK.distance, 1);
    expect(state.time).toBeLessThanOrEqual(PULL_BACK.seconds + 3 * DT);
    expect(machine.facingX).toBeLessThan(-0.9);
  });

  it('cornered, a wall right behind it, hops away another open way rather than into the wall, still facing U-7', () => {
    // A wall across the room just east of it, where straight back from U-7 would take it.
    const rows = OPEN_ROOM.map((row) => `${row.slice(0, 8)}#${row.slice(9)}`);
    const { state, machine } = skirmish(1.5, rows);
    const events = run(state, DT);
    expect(hopping(machine)).toBe(true);
    const [hop] = signals(events, HOP_SIGNAL);
    expect(hop && hop.type === 'Signal' && hop.dirX! < 0.9).toBe(true);
    const fromY = machine.y;
    run(state, DT);
    // Facing back at U-7 as it set off, not the way it goes.
    expect(machine.facingX).toBeLessThan(-0.9);
    playUntil(state, () => !hopping(machine));
    expect(Math.abs(machine.y - fromY)).toBeGreaterThan(PULL_BACK.distance * 0.6);
  });

  it('doesn\'t hop with U-7 further off than its reach', () => {
    const { state, machine } = skirmish(2.5);
    const events = run(state, DT);
    expect(signals(events, HOP_SIGNAL)).toEqual([]);
    expect(hopping(machine)).toBe(false);
  });

  it('hops only once its cooldown is over: caught close again before then, it punches instead', () => {
    const { state, machine } = skirmish(1.5);
    playUntil(state, () => machine.move.type === HOP_MOVE);
    // U-7 keeps up with it, 1 tile off, so it lands with U-7 still close.
    playUntil(state, () => {
      moveHero(state, machine.x - 1, machine.y);
      return !hopping(machine);
    });
    expect(hopCooldown(machine)).toBeGreaterThan(PULL_BACK.cooldown - PULL_BACK.seconds - 0.1);
    const events = run(state, 1.5);
    expect(signals(events, HOP_SIGNAL)).toEqual([]);
    expect(events.filter((e) => e.type === 'Swung' && e.actorId === machine.id).length).toBeGreaterThan(0);
    expect(hurt(events).length).toBeGreaterThan(0);
  });

  it('punches only with its hop spent: with it ready, it hops rather than punch', () => {
    const { state, machine } = skirmish(1.2);
    const events = run(state, 0.3);
    expect(events.filter((e) => e.type === 'Swung' && e.actorId === machine.id)).toEqual([]);
    expect(signals(events, HOP_SIGNAL)).toHaveLength(1);
  });

  it('stops short of a wall behind it', () => {
    const rows = OPEN_ROOM.map((row) => `${row.slice(0, 8)}#${row.slice(9)}`);
    const { state, machine } = skirmish(1.5, rows, 5.5);
    playUntil(state, () => machine.move.type === HOP_MOVE);
    playUntil(state, () => !hopping(machine));
    expect(machine.x).toBeLessThanOrEqual(8 - machine.r + 1e-6);
  });

  it('lines up another charge once it has hopped back to middle range', () => {
    const { state, machine } = skirmish(1.5);
    playUntil(state, () => machine.move.type === HOP_MOVE);
    playUntil(state, () => !hopping(machine));
    playUntil(state, () => chargePhase(machine) === 'windUp');
  });
});

describe('a skirmisher\'s thrusters', () => {
  it('burn as it winds up a charge, charges and hops back, and not while it walks or recovers', () => {
    const { state, machine } = skirmish(5);
    expect(burnsThrusters(machine)).toBe(false);
    run(state, DT);
    expect(burnsThrusters(machine)).toBe(true);
    playUntil(state, () => chargePhase(machine) === 'charge');
    expect(burnsThrusters(machine)).toBe(true);
    playUntil(state, () => chargePhase(machine) === 'recover');
    expect(burnsThrusters(machine)).toBe(false);
    const close = skirmish(1.5);
    run(close.state, DT);
    expect(burnsThrusters(close.machine)).toBe(true);
  });
});

