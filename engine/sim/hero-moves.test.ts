import { describe, expect, it } from 'vitest';
import { hurtHero } from './combat';
import { checkContent } from './content-checks';
import type { HeroMove } from './hero-moves';
import { currentLevel, type GameState } from './state';
import { arena, DT, OPEN_ROOM, run, withBehaviours } from './testing';

/** A move that holds the hero still for `seconds`, on a target if it's given one. */
const hold = (extra: Partial<HeroMove<{ seconds: number }>> = {}): HeroMove<{ seconds: number }> => ({
  begin: ({ memory, settings }) => {
    memory.left = settings.seconds;
    return true;
  },
  update: ({ memory, dt }) => {
    memory.left! -= dt;
    return memory.left! <= 0;
  },
  ...extra,
});

function withMove(move: HeroMove<{ seconds: number }>, enemies = [{ kind: 'dummy', x: 9.5, y: 5.5 }]): GameState {
  const state = withBehaviours(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, enemies), { heroMoves: { hold: move } });
  state.rules.hero = { ...state.rules.hero, moves: { hold: { seconds: 0.5 } } };
  return state;
}

describe('hero moves', () => {
  it('runs a move in place of walking and attacking until it says it is done, with its settings and its own memory', () => {
    const state = withMove(hold());
    run(state, DT, [{ type: 'move', name: 'hold' }]);
    expect(state.hero.move).toMatchObject({ name: 'hold', targetId: null });
    run(state, 0.3, [{ type: 'walk', x: 1.5, y: 1.5 }]);
    expect(state.hero.x).toBe(5.5);
    run(state, 0.3);
    expect(state.hero.move).toBeNull();
    run(state, 0.5, [{ type: 'walk', x: 1.5, y: 5.5 }]);
    expect(state.hero.x).toBeLessThan(5.5);
  });

  it("drops commands while it runs, unless it's a move that commands cancel, which ends it and obeys them", () => {
    const state = withMove(hold({ commands: 'cancel' }));
    run(state, DT, [{ type: 'move', name: 'hold' }]);
    run(state, 0.2, [{ type: 'walk', x: 1.5, y: 5.5 }]);
    expect(state.hero.move).toBeNull();
    expect(state.hero.x).toBeLessThan(5.5);
  });

  it('can be started on a fallen enemy, and is given it standing or fallen', () => {
    const targets: boolean[] = [];
    const state = withMove(hold({ update: ({ target }) => (targets.push(Boolean(target?.dead)), true) }));
    const dummy = currentLevel(state).enemies[0]!;
    dummy.dead = true;
    run(state, DT, [{ type: 'move', name: 'hold', enemyId: dummy.id }]);
    expect(targets).toEqual([true]);
  });

  it("starts on an enemy that's there, and stops what the hero was attacking", () => {
    const state = withMove(hold());
    const dummy = currentLevel(state).enemies[0]!;
    run(state, DT, [{ type: 'attack', enemyId: dummy.id }]);
    run(state, DT, [{ type: 'move', name: 'hold', enemyId: dummy.id }]);
    expect(state.hero.move?.targetId).toBe(dummy.id);
    expect(state.hero.targetId).toBeNull();
    run(state, 1);
    run(state, DT, [{ type: 'move', name: 'hold', enemyId: 999 }]);
    expect(state.hero.move).toBeNull();
  });

  it("doesn't start a move that won't begin, an unknown one, or a second while one runs", () => {
    const state = withMove(hold({ begin: () => false }));
    run(state, DT, [{ type: 'move', name: 'hold' }, { type: 'move', name: 'nothing' }]);
    expect(state.hero.move).toBeNull();
    const steps: number[] = [];
    const again = withMove(hold({ begin: ({ memory }) => ((memory.left = 1), steps.push(1), true) }));
    run(again, 0.2, [{ type: 'move', name: 'hold' }, { type: 'move', name: 'hold' }]);
    expect(steps).toEqual([1]);
  });

  it('keeps the hero from harm only during a move that says so, and ends any move when the hero falls', () => {
    const shielded = withMove(hold({ unharmed: true }));
    run(shielded, DT, [{ type: 'move', name: 'hold' }]);
    hurtHero(shielded, 30, []);
    expect(shielded.hero.hp).toBe(shielded.hero.maxHp);
    const open = withMove(hold());
    run(open, DT, [{ type: 'move', name: 'hold' }]);
    hurtHero(open, open.hero.hp, []);
    run(open, DT);
    expect(open.hero.move).toBeNull();
  });

  it('is a content mistake for the hero to have settings for a move the game has none for', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
    const content = {
      levels: Object.values(state.levels).map((l) => ({ level: l.level, spawns: [], camps: [], npcs: [] })),
      startLevel: 'home', hero: { ...state.rules.hero, moves: { leap: {} } }, enemies: {}, npcRadius: 0.3, npcs: {}, quest: [{}],
    };
    expect(checkContent(content)).toContain('the hero has settings for the move "leap", which the game has no hero move for');
  });
});
