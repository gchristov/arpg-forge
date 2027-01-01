import { describe, expect, it } from 'vitest';
import { damageEnemy, killEnemy } from '../combat';
import { chooseStandard, type EnemyBrain } from '../enemy-brain';
import { currentLevel, type Enemy, type GameState } from '../state';
import { arena, DT, ofType, OPEN_ROOM, run, withBehaviours } from '../testing';
import type { BreakCause, MoveType } from './move';
import { MOVES } from './names';
import { phaseOf } from './phases';
import { DECISION_SECONDS } from './runner';

/** A brain that picks `pose` (0.5 s, playing `posing`) whenever it can, counting each pick and each move broken. */
function poser(holds: BreakCause[] = []) {
  const picks: number[] = [];
  const broken: BreakCause[] = [];
  const pose: MoveType = {
    start: () => ({ clip: 'posing', length: 0.5 }),
    run: () => {},
    holds: (_move, cause) => holds.includes(cause),
    broken: (_hit, _move, cause) => void broken.push(cause),
  };
  const brain: EnemyBrain<unknown> = {
    moves: { pose },
    choose: ({ state }) => {
      picks.push(state.time);
      return 'pose';
    },
  };
  return { brain, picks, broken };
}

/** A brute in an open room with the hero out of its sight, run by `brain`. */
function withBrain(brain: EnemyBrain<unknown>, kind = 'brute'): { state: GameState; enemy: Enemy } {
  const state = withBehaviours(arena(OPEN_ROOM, { x: 1.5, y: 1.5 }, [{ kind, x: 15.5, y: 15.5 }]), { brains: { test: brain } });
  state.rules.enemies = { ...state.rules.enemies, [kind]: { ...state.rules.enemies[kind]!, brain: { test: {} } } };
  return { state, enemy: currentLevel(state).enemies[0]! };
}

/** Steps the rules one at a time for `seconds`, noting each step the move `name` the enemy is in. */
function stepsIn(state: GameState, enemy: Enemy, seconds: number, name: string): number {
  let steps = 0;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    run(state, DT);
    if (enemy.move.name === name) steps++;
  }
  return steps;
}

describe('the move runner', () => {
  it('runs a move its full length, picking the next only as it ends', () => {
    const { brain, picks } = poser();
    const { state, enemy } = withBrain(brain);
    run(state, DT);
    expect(enemy.move).toEqual(expect.objectContaining({ name: 'pose', clip: 'posing', length: 0.5, open: false }));
    const started = enemy.move.startedAt;
    while (enemy.move.startedAt === started) run(state, DT);
    expect(enemy.move.startedAt - started).toBeCloseTo(0.5, 6);
    expect(picks.map((t) => t - picks[0]!)).toEqual([0, expect.closeTo(0.5, 6)]);
  });

  it('re-picks an open-ended move at its decision points, and sooner once the brain would pick another', () => {
    const state = arena(OPEN_ROOM, { x: 1.5, y: 1.5 }, [{ kind: 'brute', x: 15.5, y: 15.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    run(state, DT);
    expect([brute.move.name, brute.move.open, brute.move.length]).toEqual([MOVES.wander, true, DECISION_SECONDS]);
    const starts = [brute.move.startedAt];
    for (let i = 0; i < 60; i++) {
      run(state, DT);
      if (brute.move.startedAt !== starts.at(-1)) starts.push(brute.move.startedAt);
    }
    expect(starts.length).toBeGreaterThanOrEqual(4);
    for (let k = 1; k < starts.length; k++) expect(starts[k]! - starts[k - 1]!).toBeCloseTo(DECISION_SECONDS, 6);
    expect(brute.move.name).toBe(MOVES.wander);
    // It sees the hero: it stops wandering that step, not at its next decision point.
    state.hero.x = state.hero.prevX = brute.x - 3;
    state.hero.y = state.hero.prevY = brute.y;
    run(state, DT);
    expect(brute.move.name).toBe(MOVES.walk);
  });

  it('breaks a move for a stun, which plays out as its own move, then picks afresh', () => {
    const { brain, broken } = poser();
    const { state, enemy } = withBrain(brain);
    run(state, DT);
    enemy.stunnedFor = 0.3;
    run(state, DT);
    expect([enemy.move.name, broken]).toEqual([MOVES.stunned, ['stun']]);
    // The stun's steps after the first, one more where the steps add up a hair short of it.
    const stunned = stepsIn(state, enemy, 0.5, MOVES.stunned);
    expect([Math.round(0.3 / DT) - 1, Math.round(0.3 / DT)]).toContain(stunned);
    expect(enemy.move.name).toBe('pose');
  });

  it('carries a move that holds on through a stun, the stun counting down meanwhile', () => {
    const { brain, broken } = poser(['stun']);
    const { state, enemy } = withBrain(brain);
    run(state, DT);
    const started = enemy.move.startedAt;
    enemy.stunnedFor = 0.2;
    run(state, 0.3);
    expect([enemy.move.startedAt, broken, enemy.stunnedFor]).toEqual([started, [], 0]);
  });

  it('breaks every move, one that holds on through everything too, on death', () => {
    const { brain, broken } = poser(['stun', 'knockBack', 'hit', 'fightOver', 'held']);
    const { state, enemy } = withBrain(brain);
    run(state, DT);
    killEnemy(state, enemy, []);
    expect([enemy.move.name, broken]).toEqual([MOVES.down, ['death']]);
  });

  it('breaks a move for a knock-back only on a kind that isn\'t steady', () => {
    for (const steady of [false, true]) {
      const { brain, broken } = poser();
      const { state, enemy } = withBrain(brain);
      state.rules.enemies.brute = { ...state.rules.enemies.brute!, steady };
      run(state, DT);
      damageEnemy(state, enemy, 1, false, 1, 0, 0.5, []);
      expect(broken, steady ? 'steady' : 'not steady').toEqual(steady ? [] : ['knockBack']);
      expect(enemy.move.name).toBe(steady ? 'pose' : MOVES.stand);
    }
  });

  it('breaks a blow winding up when the chase is given up, and walks home', () => {
    const state = arena(Array.from({ length: 6 }, () => '.'.repeat(40)), { x: 5.5, y: 2.5 }, [{ kind: 'brute', x: 6.4, y: 2.5 }]);
    const brute = currentLevel(state).enemies[0]!;
    brute.attackCooldown = 0;
    run(state, 2 * DT);
    expect(brute.move.name).toBe(MOVES.strike);
    state.hero.x = state.hero.prevX = 38.5;
    expect(ofType(run(state, DT), 'EnemyGaveUp')).toHaveLength(1);
    expect(brute.move.name).toBe(MOVES.goHome);
  });
});

describe('phases', () => {
  /**
   * A kind that only stands facing its foe, calm, and below half health, after a roar of 0.4 s that nothing breaks,
   * fights as the standard brain does, angry, its blows hitting for 50.
   */
  function boss(): { state: GameState; enemy: Enemy; roared: number[] } {
    const roared: number[] = [];
    const roar: MoveType = {
      start: ({ state }) => (roared.push(state.time), { clip: 'roar', length: 0.4 }),
      run: () => {},
      holds: () => true,
    };
    const state = withBehaviours(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'lord', x: 6.5, y: 5.5 }]), {
      brains: {
        calm: { choose: (turn) => (turn.foe ? MOVES.wait : MOVES.wander) },
        angry: { moves: { roar }, choose: chooseStandard },
      },
    });
    const lord = state.rules.enemies.lord!;
    state.rules.enemies.lord = {
      ...lord, brain: { calm: {} }, phases: [{ below: 0.5, enter: 'roar', kind: { damage: [50, 50], brain: { angry: {} } } }],
    };
    return { state, enemy: currentLevel(state).enemies[0]!, roared };
  }

  it('enters a phase its health falls into as its move ends, playing the phase\'s entry move in full, then fights by the phase\'s numbers and brain', () => {
    const { state, enemy, roared } = boss();
    state.hero.hp = state.hero.maxHp = 1e6;
    run(state, 0.5);
    expect(phaseOf(enemy)).toBe(0);
    enemy.hp = enemy.maxHp * 0.4;
    run(state, DT);
    expect([phaseOf(enemy), enemy.move.name]).toEqual([1, 'roar']);
    enemy.stunnedFor = 0.2;
    expect(stepsIn(state, enemy, 0.5, 'roar')).toBe(Math.round(0.4 / DT) - 1);
    expect(roared).toHaveLength(1);
    const before = state.hero.hp;
    run(state, 3);
    // The phase's brain is the standard one: it strikes now, for the phase's damage.
    expect(before - state.hero.hp).toBeGreaterThan(0);
    expect((before - state.hero.hp) % 50).toBe(0);
  });

  it('keeps to its kind as given while its health stays above every phase', () => {
    const { state, enemy, roared } = boss();
    enemy.hp = enemy.maxHp * 0.6;
    run(state, 1);
    expect([phaseOf(enemy), roared]).toEqual([0, []]);
  });
});
