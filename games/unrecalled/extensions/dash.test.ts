import { describe, expect, it } from 'vitest';
import { currentLevel, type GameState } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run, TEST_HERO, withBehaviours } from '../rules/testing';
import { DASH, dashCommand, DASH_SIGNAL, type DashSettings } from './dash';

const DASH_SETTINGS: DashSettings = { cost: 20, distance: 3, speed: 4, seconds: 0.35 };

/** U-7 facing east in an open room, with the dash and these machines. */
function dashRoom(enemies: Array<{ kind: string; x: number; y: number }>): GameState {
  return withBehaviours(
    arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, enemies, 1, { ...TEST_HERO, facingX: 1, facingY: 0, moves: { dash: DASH_SETTINGS } }),
    { heroMoves: { dash: DASH } },
  );
}

describe('dash', () => {
  it('rushes the way U-7 is going for its charge, even with a machine close by, and goes for none', () => {
    const state = dashRoom([{ kind: 'dummy', x: 5.5, y: 9.5 }]);
    const events = run(state, DASH_SETTINGS.seconds, [dashCommand()]);
    expect(ofType(events, 'Signal').map((s) => s.name)).toEqual([DASH_SIGNAL]);
    expect(state.hero.resource).toBeLessThan(state.hero.maxResource - DASH_SETTINGS.cost + 1);
    expect(state.hero.x).toBeCloseTo(5.5 + DASH_SETTINGS.distance, 1);
    expect(Math.abs(state.hero.y - 5.5)).toBeLessThan(0.1);
    expect([state.hero.move, state.hero.targetId]).toEqual([null, null]);
  });

  it('rushes a few tiles the way U-7 faces, quicker than walking', () => {
    const state = dashRoom([]);
    run(state, DASH_SETTINGS.seconds, [dashCommand()]);
    expect(state.hero.x).toBeCloseTo(5.5 + DASH_SETTINGS.distance, 1);
    expect([state.hero.move, state.hero.targetId]).toEqual([null, null]);
  });

  it('is refused without the charge for it', () => {
    const state = dashRoom([]);
    state.hero.resource = DASH_SETTINGS.cost - 5;
    const events = run(state, DT, [dashCommand()]);
    expect(ofType(events, 'Refused')).toHaveLength(1);
    expect(state.hero.move).toBeNull();
  });
});
