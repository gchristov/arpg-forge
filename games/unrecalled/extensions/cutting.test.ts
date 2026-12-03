import { describe, expect, it } from 'vitest';
import { currentLevel, type GameState } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run, withBehaviours } from '../rules/testing';
import { CUT, HEAVY_RIP, type CutSettings } from './cutting';

/** A saw that rips every 0.3 s: twice at a swing's damage, then once at three times it, knocking the machine back a tile; no charge. */
const PLAIN: CutSettings = {
  ripSeconds: 0.3, charge: 0,
  rips: [{ power: 1, knockback: 0 }, { power: 1, knockback: 0 }, { power: 3, knockback: 1 }],
};

/** The test hero with a saw in hand, and no critical hits. */
function holdingSaw(state: GameState, settings: CutSettings = PLAIN): GameState {
  withBehaviours(state, { weaponAttacks: { cut: CUT } });
  const { hero } = state.rules;
  state.rules.hero = { ...hero, melee: { ...hero.melee, critChance: 0 }, weapons: { saw: { attack: { cut: settings } } } };
  state.hero.weapon = 'saw';
  return state;
}

/** The test hero beside a dummy that never moves of itself, too tough to fall. */
function cutting(settings?: CutSettings): GameState {
  const state = holdingSaw(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 6.3, y: 5.5 }]), settings);
  const dummy = currentLevel(state).enemies[0]!;
  dummy.hp = dummy.maxHp = 1000;
  return state;
}

describe('cutting', () => {
  it('rips in a combo of three, `ripSeconds` apart, the third heavier, then starts again', () => {
    const state = cutting({ ...PLAIN, rips: PLAIN.rips.map((r) => ({ ...r, knockback: 0 })) });
    const dummy = currentLevel(state).enemies[0]!;
    const events = run(state, 1.15, [{ type: 'attack', enemyId: dummy.id }]);
    const amounts = ofType(events, 'EnemyDamaged').map((e) => e.amount);
    // A swing deals 8 to 13; the third rip three times that.
    expect(amounts).toHaveLength(4);
    for (const i of [0, 1, 3]) expect(amounts[i]).toBeGreaterThanOrEqual(8);
    for (const i of [0, 1, 3]) expect(amounts[i]).toBeLessThanOrEqual(13);
    expect(amounts[2]).toBeGreaterThanOrEqual(24);
    expect(ofType(events, 'Swung').filter((s) => s.actorId === state.hero.id)).toHaveLength(4);
    expect(ofType(events, 'Signal').filter((s) => s.name === HEAVY_RIP)).toHaveLength(1);
  });

  it('knocks the machine back only with the heavy rip, and closes in again at its own speed', () => {
    const state = cutting();
    const dummy = currentLevel(state).enemies[0]!;
    const x = dummy.x;
    run(state, 0.5, [{ type: 'attack', enemyId: dummy.id }]);
    expect(dummy.x).toBeCloseTo(x, 5);
    run(state, 0.3);
    expect(dummy.x).toBeGreaterThan(x + 0.8);
    run(state, 0.5);
    expect(state.hero.engagedId).toBe(dummy.id);
  });

  it('stands U-7 still while it rips, and starts the combo again once it stops', () => {
    const state = cutting({ ...PLAIN, rips: PLAIN.rips.map((r) => ({ ...r, knockback: 0 })) });
    const dummy = currentLevel(state).enemies[0]!;
    run(state, DT, [{ type: 'attack', enemyId: dummy.id }]);
    const { x, y } = state.hero;
    run(state, 0.4);
    expect(Math.hypot(state.hero.x - x, state.hero.y - y)).toBeLessThan(1e-9);
    run(state, 0.3, [{ type: 'walk', x: 1.5, y: 5.5 }]);
    expect(state.hero.engagedId).toBeNull();
    const again = run(state, 3, [{ type: 'attack', enemyId: dummy.id }]);
    expect(ofType(again, 'Signal').filter((s) => s.name === HEAVY_RIP).length).toBeGreaterThan(0);
    const first = ofType(again, 'EnemyDamaged')[0]!;
    expect(first.amount).toBeLessThanOrEqual(13);
  });

  it('stops cutting once the target is out of reach', () => {
    const state = cutting();
    const dummy = currentLevel(state).enemies[0]!;
    run(state, 0.2, [{ type: 'attack', enemyId: dummy.id }]);
    expect(state.hero.engagedId).not.toBeNull();
    run(state, 0.5, [{ type: 'walk', x: 1.5, y: 1.5 }]);
    expect(state.hero.engagedId).toBeNull();
    const hp = dummy.hp;
    run(state, 1);
    expect(dummy.hp).toBe(hp);
  });

  it('holds a ranged machine it\'s cutting into, so it can\'t back away', () => {
    const state = holdingSaw(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'shooter', x: 7.5, y: 5.5 }]), {
      ...PLAIN, rips: [{ power: 0.01, knockback: 0 }],
    });
    const shooter = currentLevel(state).enemies[0]!;
    shooter.mode = 'chase';
    run(state, 2, [{ type: 'attack', enemyId: shooter.id }]);
    expect(state.hero.engagedId).toBe(shooter.id);
    const at = { x: shooter.x, y: shooter.y };
    run(state, 1);
    expect(Math.hypot(shooter.x - at.x, shooter.y - at.y)).toBeLessThan(0.05);
  });

  it('builds `charge` charge with each rip', () => {
    const state = cutting({ ...PLAIN, charge: 3 });
    state.rules.hero.resourceRegen = 0;
    state.hero.resource = 0;
    const dummy = currentLevel(state).enemies[0]!;
    const events = run(state, 2, [{ type: 'attack', enemyId: dummy.id }]);
    expect(state.hero.resource).toBeCloseTo(3 * ofType(events, 'EnemyDamaged').length, 5);
  });

  it('cuts a machine that\'s down no harder than any other: finishing it is Link\'s', () => {
    // A brute, which fights back rather than giving up and healing as a dummy would.
    const dealt = (stunned: boolean): number => {
      const state = holdingSaw(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'brute', x: 6.3, y: 5.5 }]), {
        ...PLAIN, rips: PLAIN.rips.map((r) => ({ ...r, knockback: 0 })),
      });
      const brute = currentLevel(state).enemies[0]!;
      brute.hp = brute.maxHp = 1000;
      run(state, 0.5, [{ type: 'attack', enemyId: brute.id }]);
      brute.stunnedFor = stunned ? 10 : 0;
      const hp = brute.hp;
      run(state, 3);
      return hp - brute.hp;
    };
    expect(dealt(true) / dealt(false)).toBeGreaterThan(0.8);
    expect(dealt(true) / dealt(false)).toBeLessThan(1.25);
  });

  it('reports the killing rip before the kill, and stops once its machine falls, going for no other by itself', () => {
    const state = holdingSaw(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 6.3, y: 5.5 }, { kind: 'dummy', x: 8.5, y: 7.5 }]));
    const [first, second] = currentLevel(state).enemies;
    first!.hp = first!.maxHp = 20;
    second!.stunnedFor = 10;
    const events = run(state, 2, [{ type: 'attack', enemyId: first!.id }]);
    const kill = events.findIndex((e) => e.type === 'EnemyKilled');
    expect(events[kill - 1]!.type).toBe('EnemyDamaged');
    expect(first!.dead).toBe(true);
    expect(state.hero.targetId).toBe(null);
    expect(second!.hp).toBe(second!.maxHp);
  });

  it('runs in at its own speed at a machine that\'s down, as at any other', () => {
    const covered = (stunned: boolean): number => {
      const state = holdingSaw(arena(OPEN_ROOM, { x: 2.5, y: 5.5 }, [{ kind: 'dummy', x: 9.5, y: 5.5 }]));
      const dummy = currentLevel(state).enemies[0]!;
      dummy.stunnedFor = stunned ? 10 : 0;
      run(state, 0.5, [{ type: 'attack', enemyId: dummy.id }]);
      return state.hero.x - 2.5;
    };
    expect(covered(true)).toBeCloseTo(covered(false), 5);
  });
});
