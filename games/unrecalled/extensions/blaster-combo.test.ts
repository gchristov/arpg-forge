import { describe, expect, it } from 'vitest';
import { currentLevel, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run, withBehaviours } from '../rules/testing';
import { BLAST, BLASTER_SIGNALS, type BlastSettings } from './blaster';
import type { BlastCombo } from './blaster-combo';
import { newUnrecalledData } from './unrecalled-state';

/** Shot, shot, blast: the blast twice a shot, knocking back half a tile, splashing half onto machines within a tile, for twice the charge. */
const COMBO: BlastCombo = {
  resetSeconds: 1,
  blast: { power: 2, charge: 2, knockback: 0.5, splash: { radius: 1, share: 0.5 } },
  thrust: { power: 1.5, knockback: 1, blastKnockback: 2, rootSeconds: 0.2 },
};
/** Three shots a second at a swing's damage, with no knock of their own and 2 charge each. */
const SETTINGS: BlastSettings = { range: 4.5, shotsPerSecond: 3, speed: 18, power: 1, knockback: 0, charge: 2, combo: COMBO };

/** The test hero, whose arm reaches 1.35 tiles, with the combo blaster in hand, no critical hits and no trickle of charge. */
function holdingBlaster(state: GameState): GameState {
  withBehaviours(state, { weaponAttacks: { blast: BLAST } });
  const { hero } = state.rules;
  state.rules.hero = {
    ...hero, resourceRegen: 0, melee: { ...hero.melee, critChance: 0 },
    weapons: { blaster: { engageRange: 9, reach: 9, attack: { blast: SETTINGS } } },
  };
  state.game = newUnrecalledData();
  state.hero.weapon = 'blaster';
  state.hero.resource = 0;
  return state;
}

/** The test hero with dummies that never move of themselves, too tough to fall, at these places. */
function facing(...at: Array<{ x: number; y: number }>): GameState {
  const state = holdingBlaster(arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, at.map((p) => ({ kind: 'dummy', ...p }))));
  for (const e of currentLevel(state).enemies) e.hp = e.maxHp = 1e6;
  return state;
}

const signals = (events: SimEvent[], name: string) => ofType(events, 'Signal').filter((s) => s.name === name);

/** Whether each shot fired among `events` was a blast, in order. */
function beats(events: SimEvent[]): boolean[] {
  const out: boolean[] = [];
  events.forEach((e, i) => {
    if (e.type === 'Signal' && e.name === BLASTER_SIGNALS.fired) out.push(events[i + 1]?.type === 'Signal' && (events[i + 1] as { name: string }).name === BLASTER_SIGNALS.blast);
  });
  return out;
}

describe('the blaster combo', () => {
  it('fires shot, shot, blast while attack is held, then again', () => {
    const state = facing({ x: 8.5, y: 5.5 });
    const dummy = currentLevel(state).enemies[0]!;
    const events = run(state, 1.9, [{ type: 'attack', enemyId: dummy.id }]);
    expect(beats(events)).toEqual([false, false, true, false, false, true]);
  });

  it('lands the blast twice as hard, knocking its machine back, splashing half onto one near it, for twice the charge', () => {
    const state = facing({ x: 8.5, y: 5.5 }, { x: 8.5, y: 6.4 }, { x: 8.5, y: 8.5 });
    const [dummy, near, far] = currentLevel(state).enemies;
    const shots = run(state, 0.6, [{ type: 'attack', enemyId: dummy!.id }]);
    const shotHits = ofType(shots, 'EnemyDamaged');
    expect(shotHits.map((h) => h.enemyId)).toEqual([dummy!.id, dummy!.id]);
    expect(state.hero.resource).toBe(4);
    const x = dummy!.x;
    const blast = run(state, 0.48);
    const [hit, splash, ...more] = ofType(blast, 'EnemyDamaged');
    expect(more).toEqual([]);
    expect(hit!.enemyId).toBe(dummy!.id);
    expect(hit!.amount).toBeGreaterThanOrEqual(16);
    expect(splash!.enemyId).toBe(near!.id);
    expect(splash!.amount).toBe(Math.round(hit!.amount / 2));
    expect(far!.hp).toBe(far!.maxHp);
    expect(dummy!.x - x).toBeCloseTo(0.5, 1);
    expect(state.hero.resource).toBe(8);
  });

  it('takes one beat a tap, and starts again from the first after a second without firing', () => {
    const state = facing();
    const tap = (): SimEvent[] => run(state, 0.4, [{ type: 'attackNearest' }]);
    expect([...beats(tap()), ...beats(tap()), ...beats(tap()), ...beats(tap())]).toEqual([false, false, true, false]);
    run(state, 1.1);
    expect([...beats(tap()), ...beats(tap()), ...beats(tap())]).toEqual([false, false, true]);
  });

  it('thrusts into a machine within arm\'s reach instead of shooting: at once, harder, knocking it back a tile', () => {
    const state = facing({ x: 6.8, y: 5.5 });
    const dummy = currentLevel(state).enemies[0]!;
    const x = dummy.x;
    const events = run(state, DT, [{ type: 'attack', enemyId: dummy.id }]);
    expect(state.projectiles).toEqual([]);
    expect(signals(events, BLASTER_SIGNALS.thrust)).toHaveLength(1);
    const [hit] = ofType(events, 'EnemyDamaged');
    // A swing's 8 to 13, half as hard again.
    expect(hit!.amount).toBeGreaterThanOrEqual(12);
    expect(hit!.amount).toBeLessThanOrEqual(20);
    run(state, 0.3);
    expect(dummy.x - x).toBeCloseTo(1, 1);
  });

  it('shoots rather than thrusts at a machine just past arm\'s reach', () => {
    const state = facing({ x: 7.5, y: 5.5 });
    const dummy = currentLevel(state).enemies[0]!;
    const events = run(state, DT, [{ type: 'attack', enemyId: dummy.id }]);
    expect(state.projectiles.map((p) => p.kind)).toEqual(['weapon']);
    expect(signals(events, BLASTER_SIGNALS.thrust)).toEqual([]);
  });

  it('knocks a machine back further with a thrust on the blast\'s beat', () => {
    const state = facing({ x: 6.8, y: 5.5 });
    const dummy = currentLevel(state).enemies[0]!;
    // Two beats shot away from it first, as if it weren't there.
    dummy.dead = true;
    state.hero.facingX = -1;
    run(state, 0.4, [{ type: 'attackNearest' }]);
    run(state, 0.4, [{ type: 'attackNearest' }]);
    dummy.dead = false;
    const x = dummy.x;
    run(state, 0.6, [{ type: 'attack', enemyId: dummy.id }]);
    expect(dummy.x - x).toBeCloseTo(2, 1);
  });

  it('roots U-7 for the thrust alone as it walks past a machine, then walks on', () => {
    const state = facing({ x: 6.5, y: 6.5 });
    const dummy = currentLevel(state).enemies[0]!;
    state.hero.targetId = dummy.id;
    const walk = run(state, DT, [{ type: 'walk', x: 5.5, y: 12.5 }]);
    expect(signals(walk, BLASTER_SIGNALS.thrust)).toHaveLength(1);
    const y = state.hero.y;
    run(state, 0.15);
    expect(state.hero.y).toBeCloseTo(y, 5);
    run(state, 0.3);
    expect(state.hero.y).toBeGreaterThan(y + 0.5);
  });
});
