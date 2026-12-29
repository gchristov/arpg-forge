import { describe, expect, it } from 'vitest';
import { damageEnemy, hurtHero } from '../rules/combat';
import { startMove } from '../rules/hero-moves';
import { currentLevel, type Command, type GameState, type SimEvent } from '../rules/state';
import type { Vec2 } from '../../../engine/core/math';
import { DT, ofType, TEST_HERO } from '../rules/testing';
import { unrecalledStep } from '../step';
import { BASIC_ATTACK, SWING_SIGNALS, type BasicAttackSettings } from './basic-attack';
import { LINK_MOVE } from './link';
import { partsArena, PRESS, withAllies } from './parts-testing';
import { unrecalled } from './unrecalled-state';

/** Just within reach of U-7, east of it, at (5.5, 5.5). */
const NEAR_X = 5.5 + TEST_HERO.radius + 0.3 + 0.2;
const BUFFER = 0.25;

/**
 * U-7 facing a dummy just within reach (and the wreck of a machine further off to Link onto, when `wreck`), keeping
 * presses `buffer` seconds before it can swing again. Its test swing is 0.3 s, its blow 0.1 s in.
 */
function setUp(buffer = BUFFER, wreck = false): GameState {
  const state = partsArena([{ kind: 'dummy', x: NEAR_X, y: 5.5 }, ...(wreck ? [{ kind: 'brute', x: 5.5, y: 7 }] : [])]);
  (state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings).buffer = buffer;
  if (wreck) {
    withAllies(state);
    damageEnemy(state, currentLevel(state).enemies[1]!, 1e6, false, 0, 0, 0, []);
  }
  return state;
}

/**
 * Plays Unrecalled's own step for `seconds`, sending the commands `at` gives for each step's index, steering the way
 * `steerAt` gives.
 */
function play(
  state: GameState,
  seconds: number,
  at: (step: number) => Command[] = () => [],
  steerAt: (step: number) => Vec2 | null = () => null,
): Array<{ time: number; events: SimEvent[] }> {
  const steps = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const events = unrecalledStep(state, { commands: at(i), held: null, steer: steerAt(i) }, DT);
    steps.push({ time: state.time, events });
  }
  return steps;
}

/** The machine each swing started at was aimed at, if any. */
const swingTargets = (steps: Array<{ time: number; events: SimEvent[] }>): Array<number | undefined> =>
  steps.flatMap((s) => ofType(s.events, 'Signal').filter((e) => e.name === SWING_SIGNALS.swung).map((e) => e.enemyId));

/** The game times each swing started at. */
const swingTimes = (steps: Array<{ time: number; events: SimEvent[] }>): number[] =>
  steps.filter((s) => ofType(s.events, 'Signal').some((e) => e.name === SWING_SIGNALS.swung)).map((s) => s.time);

/** A press of attack on the first step, and one more at step `again`. */
const pressAt = (again: number) => (step: number): Command[] => (step === 0 || step === again ? [PRESS] : []);

/** The game time U-7 can next swing. */
const readyAtOf = (state: GameState) => unrecalled(state).basicAttack.readyAt;

describe('a press of attack during a swing', () => {
  it('is lost with no buffer: a press before U-7 can swing again does nothing', () => {
    const state = setUp(0);
    expect(swingTimes(play(state, 1, pressAt(10)))).toHaveLength(1);
  });

  it('is kept towards the end of the swing, and swings again the moment U-7 can', () => {
    const state = setUp();
    let readyAt = 0;
    const steps = play(state, 1, (step) => {
      if (step === 1) readyAt = readyAtOf(state);
      return pressAt(10)(step);
    });
    const times = swingTimes(steps);
    expect(times).toHaveLength(2);
    // 10 steps in, the press came less than the buffer before U-7 could swing again.
    expect(readyAt - 11 * DT).toBeLessThan(BUFFER);
    expect(times[1]!).toBeGreaterThanOrEqual(readyAt - 1e-9);
    expect(times[1]! - readyAt).toBeLessThan(DT);
  });

  it('swings again on the same step as holding attack would', () => {
    const tapped = swingTimes(play(setUp(), 1, pressAt(10)));
    const held = swingTimes(play(setUp(), 0.4, () => [PRESS]));
    expect(tapped[1]).toBeCloseTo(held[1]!, 9);
  });

  it('is dropped when it comes too early in the swing', () => {
    const state = setUp();
    const steps = play(state, 1, pressAt(1));
    expect(readyAtOf(state) - 2 * DT).toBeGreaterThan(BUFFER);
    expect(swingTimes(steps)).toHaveLength(1);
  });

  it('is dropped by a Link that starts before it plays, and doesn\'t swing after the Link', () => {
    const state = setUp(BUFFER, true);
    const wreck = currentLevel(state).enemies[1]!;
    play(state, 11 * DT, pressAt(10));
    expect(unrecalled(state).basicAttack.buffered).toBe(true);
    const events: SimEvent[] = [];
    startMove(state, LINK_MOVE, wreck.id, events);
    expect(state.hero.move?.name).toBe(LINK_MOVE);
    const after = play(state, 2);
    expect(unrecalled(state).basicAttack.buffered).toBe(false);
    expect(swingTimes(after)).toEqual([]);
  });

  it('is dropped when U-7 dies, or is told to walk away', () => {
    const dying = setUp();
    play(dying, 11 * DT, pressAt(10));
    hurtHero(dying, 10_000, []);
    expect(swingTimes(play(dying, 1))).toEqual([]);
    expect(unrecalled(dying).basicAttack.buffered).toBe(false);

    const walking = setUp();
    const steps = play(walking, 1, (step) => (step === 11 ? [{ type: 'walk', x: 3, y: 5.5 }] : pressAt(10)(step)));
    expect(swingTimes(steps)).toHaveLength(1);
  });

  it('is dropped when the stick walks U-7 away between swings, and U-7 keeps walking', () => {
    const state = setUp();
    const west = { x: -1, y: 0 };
    const steerWest = (step: number) => (step > 10 ? west : null);
    const before = play(state, 16 * DT, pressAt(10), steerWest);
    // Free of its swing, walking, and not yet able to swing again.
    expect(unrecalled(state).basicAttack.swing).toBeNull();
    expect(state.time).toBeLessThan(readyAtOf(state));
    expect(unrecalled(state).basicAttack.buffered).toBe(false);
    const after = play(state, 1, () => [], () => west);
    expect(swingTimes([...before, ...after])).toHaveLength(1);
    expect(state.hero.x).toBeLessThan(5);
    expect(state.hero.moving).toBe(true);
  });

  it('gives way to a click on another machine, which the next swing goes to', () => {
    // A ahead within reach, which the kept press would aim at; B further off, still ahead, clicked while it's kept.
    const state = partsArena([{ kind: 'dummy', x: NEAR_X, y: 5.5 }, { kind: 'dummy', x: 7.5, y: 6.6 }]);
    (state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings).buffer = BUFFER;
    const [a, b] = currentLevel(state).enemies;
    const steps = play(state, 1.5, (step) => (step === 11 ? [{ type: 'attack', enemyId: b!.id }] : pressAt(10)(step)));
    expect(swingTargets(steps).slice(0, 2)).toEqual([a!.id, b!.id]);
  });
});
