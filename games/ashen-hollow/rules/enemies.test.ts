import type { AbilityTurn } from './abilities';
import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { currentLevel } from './state';
import { arena, ofType, OPEN_ROOM, run, withBehaviours } from './testing';

const enemiesOf = (state: ReturnType<typeof arena>) => currentLevel(state).enemies;

describe('enemy behaviour', () => {
  it('wanders near home while it cannot see the hero', () => {
    const state = arena(OPEN_ROOM, { x: 1.5, y: 1.5 }, [{ kind: 'brute', x: 15.5, y: 15.5 }]);
    run(state, 20);
    const brute = enemiesOf(state)[0]!;
    expect(brute.mode).toBe('idle');
    expect(dist(brute.x, brute.y, 15.5, 15.5)).toBeLessThan(2.5 * Math.SQRT2 + 0.5);
  });

  it('notices the hero within aggro range, chases and hits for its damage', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'brute', x: 10.5, y: 5.5 }]);
    const events = run(state, 4);
    expect(ofType(events, 'EnemyAlerted')).toHaveLength(1);
    const hurts = ofType(events, 'HeroHurt');
    expect(hurts.length).toBeGreaterThan(0);
    for (const h of hurts) expect(h.amount).toBeGreaterThanOrEqual(4), expect(h.amount).toBeLessThanOrEqual(7);
  });

  it('gives up when the hero gets far away, walks home and heals', () => {
    const state = arena(Array.from({ length: 6 }, () => '.'.repeat(40)), { x: 5.5, y: 2.5 }, [{ kind: 'brute', x: 9.5, y: 2.5 }]);
    const brute = enemiesOf(state)[0]!;
    run(state, 0.5);
    expect(brute.mode).toBe('chase');
    brute.hp = 10;
    state.hero.x = state.hero.prevX = 38.5;
    const events = run(state, 0.1);
    expect(ofType(events, 'EnemyGaveUp')).toHaveLength(1);
    const before = brute.hp;
    for (let i = 0; i < 600 && brute.mode !== 'idle'; i++) run(state, 1 / 60);
    expect(brute.mode).toBe('idle');
    expect(brute.hp).toBeGreaterThan(before);
    expect(dist(brute.x, brute.y, 9.5, 2.5)).toBeLessThan(0.5);
  });

  it('wakes up and chases when hit', () => {
    const state = arena(OPEN_ROOM, { x: 2.5, y: 5.5 }, [{ kind: 'brute', x: 12.5, y: 5.5 }]);
    run(state, 1.5, [{ type: 'useSkill', slot: 0 }]);
    expect(enemiesOf(state)[0]!.mode).toBe('chase');
  });

  it('shoots from range when it can see the hero, and the shot hurts', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'shooter', x: 10.5, y: 5.5 }]);
    const events = run(state, 4);
    expect(ofType(events, 'ShotFired').length).toBeGreaterThan(0);
    const hurts = ofType(events, 'HeroHurt');
    expect(hurts.length).toBeGreaterThan(0);
    for (const h of hurts) expect(h.amount).toBeGreaterThanOrEqual(5), expect(h.amount).toBeLessThanOrEqual(9);
  });

  it('backs away from a hero who gets close, if it is a shooter', () => {
    const state = arena(OPEN_ROOM, { x: 9.5, y: 5.5 }, [{ kind: 'shooter', x: 10.5, y: 5.5 }]);
    run(state, 1);
    expect(enemiesOf(state)[0]!.x).toBeGreaterThan(10.6);
  });
});

describe('abilities', () => {
  it('run each step an enemy that lists them fights the hero, with its settings and a memory of its own', () => {
    const turns: Array<{ setting: number; turn: number }> = [];
    const count = {
      count: {
        fight: ({ settings, memory }: AbilityTurn<{ setting: number }>) => {
          memory.turn = (memory.turn ?? 0) + 1;
          turns.push({ setting: settings.setting, turn: memory.turn });
        },
      },
    };
    const state = withBehaviours(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'lord', x: 7.5, y: 5.5 }]), { abilities: count });
    state.rules.enemies.lord = { ...state.rules.enemies.lord!, abilities: { count: { setting: 7 } } };
    run(state, 3 / 60);
    expect(turns.length).toBeGreaterThan(0);
    expect(turns[0]).toEqual({ setting: 7, turn: 1 });
    expect(turns.at(-1)!.turn).toBe(turns.length);
  });
});

describe('bosses', () => {
  it('is not knocked back by hits', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'lord', x: 6.5, y: 5.5 }]);
    const lord = enemiesOf(state)[0]!;
    lord.windUp = -1;
    lord.attackCooldown = 99;
    const before = lord.x;
    const events = run(state, 0.4, [{ type: 'attack', enemyId: lord.id }]);
    expect(ofType(events, 'EnemyDamaged').length).toBeGreaterThan(0);
    expect(lord.x).toBeLessThanOrEqual(before);
  });
});

describe('bodies', () => {
  it('push apart instead of overlapping', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 5.6, y: 5.5 }]);
    run(state, 0.5);
    const dummy = enemiesOf(state)[0]!;
    expect(dist(state.hero.x, state.hero.y, dummy.x, dummy.y)).toBeGreaterThan(0.5);
  });
  it('keeps a fallen enemy while it fades, then removes it', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 9.5, y: 5.5 }]);
    currentLevel(state).enemies[0]!.dead = true;
    run(state, 0.9);
    expect(currentLevel(state).enemies).toHaveLength(1);
    run(state, 0.2);
    expect(currentLevel(state).enemies).toEqual([]);
  });
});
