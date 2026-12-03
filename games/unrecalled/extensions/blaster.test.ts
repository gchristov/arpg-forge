import { describe, expect, it } from 'vitest';
import { currentLevel, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run, withBehaviours } from '../rules/testing';
import { BLAST, BLASTER_SIGNALS, type BlastSettings } from './blaster';

/** Three shots a second at a swing's damage, from up to 4.5 tiles, flying 18 tiles a second and giving 2 charge each. */
const PLAIN: BlastSettings = { range: 4.5, shotsPerSecond: 3, speed: 18, power: 1, knockback: 0, charge: 2 };

/** The test hero with a blaster in hand that walks into range from 9 tiles off, no critical hits and no trickle of charge. */
function holdingBlaster(state: GameState, settings: BlastSettings = PLAIN): GameState {
  withBehaviours(state, { weaponAttacks: { blast: BLAST } });
  const { hero } = state.rules;
  state.rules.hero = {
    ...hero, resourceRegen: 0, melee: { ...hero.melee, critChance: 0 },
    weapons: { blaster: { engageRange: 9, reach: 9, attack: { blast: settings } } },
  };
  state.hero.weapon = 'blaster';
  state.hero.resource = 0;
  return state;
}

/** The test hero 3 tiles from a dummy that never moves of itself, too tough to fall. */
function shooting(settings?: BlastSettings): GameState {
  const state = holdingBlaster(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 8.5, y: 5.5 }]), settings);
  const dummy = currentLevel(state).enemies[0]!;
  dummy.hp = dummy.maxHp = 1e6;
  return state;
}

const fired = (events: SimEvent[]) => ofType(events, 'Signal').filter((s) => s.name === BLASTER_SIGNALS.fired);

describe('the blaster', () => {
  it('fires `shotsPerSecond` shots a second at its target, standing', () => {
    const state = shooting();
    const dummy = currentLevel(state).enemies[0]!;
    const { x, y } = state.hero;
    const events = run(state, 3, [{ type: 'attack', enemyId: dummy.id }]);
    expect(fired(events).length).toBeGreaterThanOrEqual(9);
    expect(fired(events).length).toBeLessThanOrEqual(10);
    expect(Math.hypot(state.hero.x - x, state.hero.y - y)).toBeLessThan(1e-9);
  });

  it('hits its target with a shot that flies there, for a swing\'s damage times `power`', () => {
    const state = shooting({ ...PLAIN, power: 2 });
    const dummy = currentLevel(state).enemies[0]!;
    const first = run(state, DT, [{ type: 'attack', enemyId: dummy.id }]);
    expect(fired(first)).toHaveLength(1);
    expect(state.projectiles.map((p) => p.kind)).toEqual(['weapon']);
    expect(ofType(first, 'EnemyDamaged')).toEqual([]);
    // 3 tiles at 18 a second, less the dummy's edge and the shot's reach: about a tenth of a second.
    const landed = run(state, 0.2);
    const [hit] = ofType(landed, 'EnemyDamaged');
    expect(hit!.enemyId).toBe(dummy.id);
    expect(hit!.amount).toBeGreaterThanOrEqual(16);
    expect(hit!.amount).toBeLessThanOrEqual(26);
    expect(ofType(landed, 'ShotLanded')[0]!.enemyId).toBe(dummy.id);
  });

  it('gives `charge` charge for each shot that lands', () => {
    const state = shooting();
    const dummy = currentLevel(state).enemies[0]!;
    const events = run(state, 2, [{ type: 'attack', enemyId: dummy.id }]);
    const hits = ofType(events, 'EnemyDamaged').length;
    expect(hits).toBeGreaterThan(4);
    expect(state.hero.resource).toBeCloseTo(2 * hits, 5);
  });

  it('knocks a machine back `knockback` tiles a shot', () => {
    const state = shooting({ ...PLAIN, knockback: 0.2 });
    const dummy = currentLevel(state).enemies[0]!;
    const x = dummy.x;
    run(state, 0.3, [{ type: 'attack', enemyId: dummy.id }]);
    expect(dummy.x - x).toBeCloseTo(0.2, 1);
  });

  it('walks into range of a target further off, then fires', () => {
    const state = holdingBlaster(arena(OPEN_ROOM, { x: 2.5, y: 5.5 }, [{ kind: 'dummy', x: 10.5, y: 5.5 }]));
    const dummy = currentLevel(state).enemies[0]!;
    const walking = run(state, 0.5, [{ type: 'attack', enemyId: dummy.id }]);
    expect(fired(walking)).toEqual([]);
    expect(state.hero.x).toBeGreaterThan(3.5);
    const events = run(state, 2);
    expect(fired(events).length).toBeGreaterThan(0);
  });

  it('keeps firing at its target as U-7 walks, and lets go of it once it\'s out of range', () => {
    const state = shooting();
    const dummy = currentLevel(state).enemies[0]!;
    run(state, DT, [{ type: 'attack', enemyId: dummy.id }]);
    const walking = run(state, 0.9, [{ type: 'walk', x: 5.5, y: 1.5 }]);
    expect(state.hero.y).toBeLessThan(3);
    expect(fired(walking).length).toBeGreaterThanOrEqual(2);
    expect(state.hero.targetId).toBe(dummy.id);
    run(state, 0.6, [{ type: 'walk', x: 1.5, y: 1.5 }]);
    expect(state.hero.targetId).toBeNull();
  });

  it('fires one shot straight ahead with nothing near, and no sooner than its rate allows', () => {
    const state = holdingBlaster(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }));
    const once = run(state, DT, [{ type: 'attackNearest' }]);
    expect(fired(once)).toHaveLength(1);
    const [shot] = state.projectiles;
    expect([shot!.vx / PLAIN.speed, shot!.vy / PLAIN.speed]).toEqual([state.hero.facingX, state.hero.facingY]);
    expect(fired(run(state, DT, [{ type: 'attackNearest' }]))).toEqual([]);
    expect(fired(run(state, 0.4, [{ type: 'attackNearest' }]))).toEqual([]);
    expect(fired(run(state, DT, [{ type: 'attackNearest' }]))).toHaveLength(1);
  });
});
