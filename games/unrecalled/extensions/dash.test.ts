import { describe, expect, it } from 'vitest';
import { hurtHero } from '../rules/combat';
import type { GameState } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run, TEST_HERO, withBehaviours } from '../rules/testing';
import { canDash, DASH, dashCommand, DASH_SIGNAL } from './dash';
import { takeAllOff } from './parts';
import { DASH_SETTINGS, wearing } from './parts-testing';
import { newUnrecalledData, unrecalled } from './unrecalled-state';

const DASH_SECONDS = DASH_SETTINGS.distance / DASH_SETTINGS.speed + 2 * DT;

/** U-7 facing east in an open room, with the dash and these machines, wearing its thrusters. */
function dashRoom(enemies: Array<{ kind: string; x: number; y: number }> = []): GameState {
  const state = withBehaviours(
    arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, enemies, 1, { ...TEST_HERO, facingX: 1, facingY: 0, moves: { dash: DASH_SETTINGS } }),
    { heroMoves: { dash: DASH } },
  );
  state.game = newUnrecalledData();
  return wearing(state, 'thrusters');
}

describe('dash', () => {
  it('needs the thrusters: without them nothing happens', () => {
    const state = dashRoom();
    takeAllOff(state);
    expect(canDash(state)).toBe(false);
    const events = run(state, DASH_SECONDS, [dashCommand()]);
    expect(ofType(events, 'Signal')).toEqual([]);
    expect([state.hero.x, state.hero.y, state.hero.move]).toEqual([5.5, 5.5, null]);
  });

  it('rushes a few tiles the way U-7 faces when not moving, for nothing, even with a machine close by, and goes for none', () => {
    const state = dashRoom([{ kind: 'dummy', x: 5.5, y: 9.5 }]);
    const events = run(state, DASH_SECONDS, [dashCommand()]);
    expect(ofType(events, 'Signal').map((s) => s.name)).toEqual([DASH_SIGNAL]);
    expect(state.hero.x).toBeCloseTo(5.5 + DASH_SETTINGS.distance, 1);
    expect(Math.abs(state.hero.y - 5.5)).toBeLessThan(0.1);
    expect([state.hero.move, state.hero.targetId]).toEqual([null, null]);
  });

  it('rushes the way the player steers, rather than the way U-7 faces', () => {
    const state = dashRoom();
    unrecalled(state).steer = { x: 0, y: 1 };
    run(state, DASH_SECONDS, [dashCommand()]);
    expect(state.hero.y).toBeCloseTo(5.5 + DASH_SETTINGS.distance, 1);
    expect(state.hero.x).toBeCloseTo(5.5, 1);
  });

  it('rushes the way U-7 is walking', () => {
    const state = dashRoom();
    state.hero.path = [{ x: 5.5, y: 1.5 }];
    run(state, DASH_SECONDS, [dashCommand()]);
    expect(state.hero.y).toBeCloseTo(5.5 - DASH_SETTINGS.distance, 1);
  });

  it('keeps U-7 from harm for its first moments, and no longer', () => {
    const state = dashRoom();
    run(state, DT, [dashCommand()]);
    hurtHero(state, 10, []);
    expect(state.hero.hp).toBe(state.hero.maxHp);
    run(state, DASH_SETTINGS.unharmed);
    hurtHero(state, 10, []);
    expect(state.hero.hp).toBe(state.hero.maxHp - 10);
  });

  it('waits out its cooldown before dashing again', () => {
    const state = dashRoom();
    run(state, DASH_SECONDS, [dashCommand()]);
    const x = state.hero.x;
    expect(ofType(run(state, DT, [dashCommand()]), 'Signal')).toEqual([]);
    expect(state.hero.x).toBe(x);
    run(state, DASH_SETTINGS.cooldown);
    expect(ofType(run(state, DT, [dashCommand()]), 'Signal').map((s) => s.name)).toEqual([DASH_SIGNAL]);
  });
});
