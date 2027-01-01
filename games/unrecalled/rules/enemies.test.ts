import type { AbilityTurn } from './abilities';
import { keepTime, sense, wander, type EnemyBrain } from './enemy-brain';
import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { damageEnemy } from './combat';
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

  it('gives up when the hero gets far away and walks home, keeping its damage', () => {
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
    expect(brute.hp).toBe(before);
    expect(dist(brute.x, brute.y, 9.5, 2.5)).toBeLessThan(0.5);
  });

  describe('on a leash of 9 tiles with a second\'s grace', () => {
    const HALL = Array.from({ length: 6 }, () => '.'.repeat(40));
    /** A brute at home at (9.5, 2.5), chasing the hero, who then stands at `heroX`. */
    function chased(heroX: number) {
      const state = arena(HALL, { x: 6.5, y: 2.5 }, [{ kind: 'brute', x: 9.5, y: 2.5 }]);
      state.rules.leash = { distance: 9, graceSeconds: 1 };
      state.hero.hp = state.hero.maxHp = 1e9;
      const brute = enemiesOf(state)[0]!;
      run(state, 0.2);
      expect(brute.mode).toBe('chase');
      brute.hp = 10;
      state.hero.x = state.hero.prevX = heroX;
      return { state, brute };
    }

    it('gives up once the hero has been past it for the grace, walks home paying the hero no heed, and keeps its damage there', () => {
      const { state, brute } = chased(20.5);
      expect(ofType(run(state, 0.9), 'EnemyGaveUp')).toEqual([]);
      expect(ofType(run(state, 0.2), 'EnemyGaveUp')).toHaveLength(1);
      expect(brute.mode).toBe('return');
      state.hero.x = state.hero.prevX = brute.x + 1;
      run(state, 0.3);
      expect(brute.mode).toBe('return');
      state.hero.x = state.hero.prevX = 30.5;
      const hurt = brute.hp;
      for (let i = 0; i < 600 && brute.mode !== 'idle'; i++) run(state, 1 / 60);
      expect([brute.mode, brute.hp]).toEqual(['idle', hurt]);
      expect(dist(brute.x, brute.y, 9.5, 2.5)).toBeLessThan(0.5);
    });

    it('keeps chasing while the hero stays within it, and comes back for the hero when hit on its way home', () => {
      const { state, brute } = chased(17.5);
      const events = run(state, 6);
      expect(ofType(events, 'EnemyGaveUp')).toEqual([]);
      expect(ofType(events, 'HeroHurt').length).toBeGreaterThan(0);
      state.hero.x = state.hero.prevX = 25.5;
      run(state, 1.1);
      expect(brute.mode).toBe('return');
      damageEnemy(state, brute, 1, false, 0, 0, 0, []);
      expect(brute.mode).toBe('chase');
    });
  });

  it('hunts the hero down from out of sight when set to, and never gives up', () => {
    const state = arena(Array.from({ length: 6 }, () => '.'.repeat(40)), { x: 2.5, y: 2.5 }, [{ kind: 'brute', x: 37.5, y: 2.5 }]);
    state.hero.hp = state.hero.maxHp = 1e9;
    const brute = enemiesOf(state)[0]!;
    brute.hunting = true;
    const events = run(state, 15);
    expect(ofType(events, 'EnemyGaveUp')).toEqual([]);
    expect(ofType(events, 'HeroHurt').length).toBeGreaterThan(0);
  });

  it('wakes up and chases when hit', () => {
    const state = arena(OPEN_ROOM, { x: 2.5, y: 5.5 }, [{ kind: 'brute', x: 12.5, y: 5.5 }]);
    const brute = enemiesOf(state)[0]!;
    damageEnemy(state, brute, 1, false, 0, 0, 0, []);
    expect(brute.mode).toBe('chase');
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

  it("are run by their kind's own brain in place of the standard one, built from the same blocks, with its settings", () => {
    const given: unknown[] = [];
    // Never notices the hero: it only keeps time and wanders.
    const unseeing: EnemyBrain<{ calm: boolean }> = {
      update(turn) {
        given.push(turn.settings);
        if (!keepTime(turn)) return;
        sense(turn);
        wander(turn);
      },
    };
    const modes = [false, true].map((own) => {
      const state = withBehaviours(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'brute', x: 7.5, y: 5.5 }]), { brains: { unseeing } });
      if (own) state.rules.enemies = { ...state.rules.enemies, brute: { ...state.rules.enemies.brute!, brain: { unseeing: { calm: true } } } };
      run(state, 3);
      const brute = enemiesOf(state)[0]!;
      return { mode: brute.mode, moved: brute.x !== 7.5 || brute.y !== 5.5 };
    });
    expect(modes).toEqual([{ mode: 'chase', moved: true }, { mode: 'idle', moved: true }]);
    expect(given[0]).toEqual({ calm: true });
  });

  it('hear when an enemy that lists them is hurt', () => {
    const heard = { hurt: 0 };
    const listen = { hurt: () => void heard.hurt++ };
    const state = withBehaviours(
      arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 6.5, y: 5.5 }, { kind: 'dummy', x: 8.5, y: 5.5 }]),
      { abilities: { listen } },
    );
    state.rules.enemies = { ...state.rules.enemies, dummy: { ...state.rules.enemies.dummy!, abilities: { listen: {} } } };
    const events = run(state, 10 / 60, [{ type: 'attack', enemyId: enemiesOf(state)[0]!.id }]);
    expect(heard.hurt).toBe(ofType(events, 'EnemyDamaged').length);
    expect(heard.hurt).toBeGreaterThan(0);
  });
});

describe('rooted enemies', () => {
  it('stay where they are, still turning and attacking, and move again once the root wears off', () => {
    // Close enough that it would back away from the hero.
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'shooter', x: 6.7, y: 5.5 }]);
    const shooter = enemiesOf(state)[0]!;
    shooter.rootedFor = 3;
    const events = run(state, 2.9);
    expect([shooter.x, shooter.y]).toEqual([6.7, 5.5]);
    expect(ofType(events, 'ShotFired').length).toBeGreaterThan(0);
    run(state, 1);
    expect(shooter.x).toBeGreaterThan(6.8);
  });
});

describe('bodies', () => {
  it('push apart instead of overlapping', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 5.6, y: 5.5 }]);
    run(state, 0.5);
    const dummy = enemiesOf(state)[0]!;
    expect(dist(state.hero.x, state.hero.y, dummy.x, dummy.y)).toBeGreaterThan(0.5);
  });
  it('keeps a fallen enemy for as long as a game says it remains, then removes it once it has faded', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 9.5, y: 5.5 }, { kind: 'dummy', x: 5.5, y: 9.5 }]);
    const [kept, gone] = currentLevel(state).enemies;
    kept!.dead = gone!.dead = true;
    kept!.remainsFor = 3;
    run(state, 2);
    expect(currentLevel(state).enemies).toEqual([kept]);
    run(state, 2.1);
    expect(currentLevel(state).enemies).toEqual([]);
  });
});
