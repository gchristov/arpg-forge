import { describe, expect, it } from 'vitest';
import { hurtHero } from '../../../engine/sim/combat';
import { useHeroMoves } from '../../../engine/sim/hero-moves';
import { currentLevel, type GameState } from '../../../engine/sim/state';
import { arena, DT, ofType, OPEN_ROOM, run, TEST_HERO } from '../../../engine/sim/testing';
import { isBroken, LINK, LINK_SIGNALS, linkCommand, linkTarget, type LinkSettings } from './link';

const SETTINGS: LinkSettings = { brokenBelow: 0.25, range: 3, lunge: 3.5, reach: 0.15, lungeSeconds: 0.8, seconds: 0.6, heal: 6 };

function linkArena(enemies: Array<{ kind: string; x: number; y: number }>, rows = OPEN_ROOM): GameState {
  useHeroMoves({ link: LINK });
  return arena(rows, { x: 5.5, y: 5.5 }, enemies, 1, { ...TEST_HERO, moves: { link: SETTINGS } });
}

const breakDown = (state: GameState, index: number) => {
  const e = currentLevel(state).enemies[index]!;
  e.hp = e.maxHp * 0.2;
  return e;
};

describe('Link, the finisher', () => {
  it('counts a machine as broken at a quarter of its health or less, and never a boss', () => {
    const state = linkArena([{ kind: 'dummy', x: 7.5, y: 5.5 }, { kind: 'lord', x: 5.5, y: 7.5 }]);
    const [dummy, lord] = currentLevel(state).enemies;
    dummy!.hp = dummy!.maxHp * 0.3;
    expect(isBroken(state, dummy!)).toBe(false);
    dummy!.hp = dummy!.maxHp * 0.25;
    expect(isBroken(state, dummy!)).toBe(true);
    lord!.hp = 1;
    expect(isBroken(state, lord!)).toBe(false);
  });

  it('marks the broken machine U-7 is fighting, or else the nearest broken one in reach and in sight', () => {
    const rows = OPEN_ROOM.map((row, y) => (y >= 3 && y <= 8 ? `${row.slice(0, 3)}#${row.slice(4)}` : row));
    const state = linkArena([{ kind: 'dummy', x: 7.5, y: 5.5 }, { kind: 'dummy', x: 6.8, y: 6.5 }, { kind: 'dummy', x: 2.5, y: 5.5 }, { kind: 'dummy', x: 12.5, y: 5.5 }], rows);
    const [far, near, behindWall, outOfReach] = currentLevel(state).enemies;
    expect(linkTarget(state)).toBeNull();
    for (const e of [far!, near!, behindWall!, outOfReach!]) e.hp = 1;
    expect(linkTarget(state)).toBe(near);
    state.hero.targetId = far!.id;
    expect(linkTarget(state)).toBe(far);
    near!.dead = far!.dead = true;
    expect(linkTarget(state)).toBeNull();
  });

  it('lunges in, holds the machine still with its hand in the core, then destroys it and patches U-7 up a little', () => {
    const state = linkArena([{ kind: 'brute', x: 8, y: 5.5 }]);
    const brute = breakDown(state, 0);
    state.hero.hp = 50;
    const started = run(state, 0.3, [linkCommand(brute.id)]);
    expect(state.hero.x).toBeGreaterThan(6.5);
    expect(brute.stunnedFor).toBeGreaterThan(0);
    expect(ofType(started, 'Signal').map((s) => s.name)).toEqual([LINK_SIGNALS.handIn]);
    expect(brute.dead).toBe(false);
    const finished = run(state, 0.6);
    expect(brute.dead).toBe(true);
    expect(ofType(finished, 'Signal').map((s) => s.name)).toEqual([LINK_SIGNALS.finished]);
    expect(ofType(finished, 'EnemyKilled')).toHaveLength(1);
    expect(ofType(finished, 'Healed').map((h) => h.amount)).toEqual([6]);
    expect(state.hero.move).toBeNull();
  });

  it('goes on to the end whatever the player taps meanwhile, and nothing hurts U-7 while it lasts', () => {
    const state = linkArena([{ kind: 'brute', x: 7, y: 5.5 }]);
    const brute = breakDown(state, 0);
    run(state, DT, [linkCommand(brute.id)]);
    run(state, 0.2, [{ type: 'walk', x: 1.5, y: 1.5 }]);
    hurtHero(state, 40, []);
    expect(state.hero.hp).toBe(state.hero.maxHp);
    run(state, 1);
    expect(brute.dead).toBe(true);
  });

  it("won't start on a machine that isn't broken, or one out of reach", () => {
    const state = linkArena([{ kind: 'brute', x: 7, y: 5.5 }, { kind: 'brute', x: 14, y: 5.5 }]);
    const [whole, far] = currentLevel(state).enemies;
    far!.hp = 1;
    run(state, DT, [linkCommand(whole!.id)]);
    expect(state.hero.move).toBeNull();
    run(state, DT, [linkCommand(far!.id)]);
    expect(state.hero.move).toBeNull();
  });
});
