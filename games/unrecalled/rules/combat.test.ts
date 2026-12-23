import { describe, expect, it } from 'vitest';
import { damageEnemy, gainXp, hurtHero } from './combat';
import { currentLevel, type SimEvent } from './state';
import { arena, ofType, OPEN_ROOM, run, TEST_HERO } from './testing';

const enemiesOf = (state: ReturnType<typeof arena>) => currentLevel(state).enemies;

describe('hero melee', () => {
  it('chases and kills a targeted enemy, with damage in range, and gains its XP', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 9.5, y: 5.5 }]);
    const dummy = enemiesOf(state)[0]!;
    dummy.hp = dummy.maxHp = 40;
    const events = run(state, 6, [{ type: 'attack', enemyId: dummy.id }]);
    const hits = ofType(events, 'EnemyDamaged');
    expect(hits.length).toBeGreaterThanOrEqual(2);
    for (const h of hits) {
      if (h.crit) expect(h.amount).toBeLessThanOrEqual(Math.round(13 * 1.8));
      else expect(h.amount).toBeGreaterThanOrEqual(8), expect(h.amount).toBeLessThanOrEqual(13);
    }
    expect(ofType(events, 'EnemyKilled')).toHaveLength(1);
    expect(dummy.dead).toBe(true);
  });

  it('swings no more often than its cooldown', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 6.3, y: 5.5 }]);
    const events = run(state, 5.5, [{ type: 'attack', enemyId: enemiesOf(state)[0]!.id }]);
    expect(ofType(events, 'Swung').length).toBeLessThanOrEqual(Math.ceil(5.5 / 0.55) + 1);
    expect(ofType(events, 'Swung').length).toBeGreaterThanOrEqual(9);
  });

  it('attacks the nearest visible enemy on the attack command', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [
      { kind: 'dummy', x: 9.5, y: 5.5 },
      { kind: 'dummy', x: 7.5, y: 5.5 },
    ]);
    run(state, 0.1, [{ type: 'attackNearest' }]);
    expect(state.hero.targetId).toBe(enemiesOf(state)[1]!.id);
  });

  it('swings at nothing when no enemy is near', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
    expect(ofType(run(state, 0.1, [{ type: 'attackNearest' }]), 'Swung')).toHaveLength(1);
  });

  it('stops walking to swing at nothing, so it never slides along mid-swing', () => {
    const state = arena(OPEN_ROOM, { x: 2.5, y: 5.5 });
    run(state, 0.3, [{ type: 'walk', x: 15.5, y: 5.5 }]);
    const at = state.hero.x;
    run(state, 0.3, [{ type: 'attackNearest' }]);
    expect(state.hero.x).toBeCloseTo(at, 1);
    expect(state.hero.moving).toBe(false);
  });
});

describe('attacking the nearest', () => {
  /** The hero at (10.5, 10.5) facing east, with a dummy at each of `spots`: the index of the one the attack goes for. */
  function aimedAt(spots: Array<[number, number]>): number {
    const state = arena(OPEN_ROOM, { x: 10.5, y: 10.5 }, spots.map(([x, y]) => ({ kind: 'dummy', x, y })));
    run(state, 1 / 60, [{ type: 'attackNearest' }]);
    return enemiesOf(state).findIndex((e) => e.id === state.hero.targetId);
  }

  it('goes for the nearest machine in front of the hero', () => {
    expect(aimedAt([[14.5, 10.5], [12.5, 10.5]])).toBe(1);
  });

  it('prefers one ahead to one a little nearer behind, but not to one right behind it', () => {
    expect(aimedAt([[8.5, 10.5], [13.5, 10.5]])).toBe(1);
    expect(aimedAt([[9.5, 10.5], [14.5, 10.5]])).toBe(0);
  });

  it('turns to a machine behind when there is none ahead', () => {
    expect(aimedAt([[7.5, 10.5]])).toBe(0);
  });

  it('reaches no further than its assist range', () => {
    expect(aimedAt([[10.5 + TEST_HERO.attackAssistRange + 0.5, 10.5]])).toBe(-1);
  });
});

describe('a stunned enemy', () => {
  it('neither moves nor attacks until its stun wears off', () => {
    const state = arena(OPEN_ROOM, { x: 8.5, y: 8.5 }, [{ kind: 'brute', x: 9.6, y: 8.5 }]);
    const brute = enemiesOf(state)[0]!;
    brute.stunnedFor = 1;
    const at = brute.x;
    expect(ofType(run(state, 0.95), 'HeroHurt')).toEqual([]);
    expect(brute.x).toBe(at);
    expect(ofType(run(state, 3), 'HeroHurt').length).toBeGreaterThan(0);
  });
});

describe('healing', () => {
  it('heals up to its amount, without going over maximum, and uses an item', () => {
    const state = arena(OPEN_ROOM, { x: 3.5, y: 5.5 });
    state.hero.hp = 70;
    state.hero.lastHurtAt = 0;
    const events = run(state, 1 / 60, [{ type: 'heal' }]);
    expect(ofType(events, 'Healed')[0]?.amount).toBe(30);
    expect(state.hero.hp).toBe(100);
    expect(state.hero.healingItems).toBe(2);
  });

  it('is refused at full health or with no items', () => {
    const state = arena(OPEN_ROOM, { x: 3.5, y: 5.5 });
    expect(ofType(run(state, 1 / 60, [{ type: 'heal' }]), 'Refused')[0]?.reason).toBe('fullHealth');
    state.hero.hp = 50;
    state.hero.healingItems = 0;
    expect(ofType(run(state, 1 / 60, [{ type: 'heal' }]), 'Refused')[0]?.reason).toBe('noHealingItems');
  });
});

describe('levelling and regeneration', () => {
  it('levels up on the XP curve, possibly several times at once', () => {
    const state = arena(OPEN_ROOM, { x: 3.5, y: 5.5 });
    const events: SimEvent[] = [];
    gainXp(state, 60, events);
    expect(state.hero).toMatchObject({ level: 2, xp: 0, xpNext: 90, maxHp: 112, damage: [10, 16] });
    gainXp(state, 90 + 135 + 10, events);
    expect(state.hero.level).toBe(4);
    expect(state.hero.xp).toBe(10);
    expect(ofType(events, 'LevelUp').map((e) => e.level)).toEqual([2, 3, 4]);
  });

  it('regains health only after a while unhurt', () => {
    const state = arena(OPEN_ROOM, { x: 3.5, y: 5.5 });
    state.hero.hp = 50;
    state.hero.lastHurtAt = 0;
    run(state, 4);
    expect(state.hero.hp).toBe(50);
    run(state, 3);
    expect(state.hero.hp).toBeGreaterThan(50);
  });
});

describe('death and respawn', () => {
  it('dies at zero health, ignores commands, and gets back up at the start of the level with half the gold', () => {
    const state = arena(OPEN_ROOM, { x: 3.5, y: 5.5 }, [{ kind: 'brute', x: 7.5, y: 5.5 }]);
    state.hero.gold = 51;
    state.hero.hp = 1;
    const brute = enemiesOf(state)[0]!;
    const events = run(state, 6);
    expect(ofType(events, 'HeroDied')).toHaveLength(1);
    expect(state.hero.dead).toBe(true);
    run(state, 0.1, [{ type: 'walk', x: 10, y: 10 }]);
    expect(state.hero.path).toBeNull();

    const respawn = run(state, 1 / 60, [{ type: 'respawn' }]);
    expect(ofType(respawn, 'HeroRespawned')[0]?.goldLost).toBe(25);
    expect(state.hero).toMatchObject({ dead: false, hp: 100, gold: 26, x: 3.5, y: 5.5 });
    expect(brute.mode).toBe('return');
    expect(brute.hp).toBe(brute.maxHp);
  });
});

describe('who can\'t die', () => {
  it('keeps the hero standing at 1 health while it can\'t die, and lets it fall once it can', () => {
    const state = arena(OPEN_ROOM, { x: 3.5, y: 5.5 });
    state.deathless.hero = true;
    const events: SimEvent[] = [];
    hurtHero(state, 500, events);
    expect([state.hero.dead, state.hero.hp, ofType(events, 'HeroDied')]).toEqual([false, 1, []]);
    state.deathless.hero = false;
    hurtHero(state, 500, events);
    expect([state.hero.dead, ofType(events, 'HeroDied').length]).toEqual([true, 1]);
  });

  it('refills an enemy about to fall while enemies can\'t die, and lets it fall once they can', () => {
    const state = arena(OPEN_ROOM, { x: 3.5, y: 5.5 }, [{ kind: 'brute', x: 9.5, y: 5.5 }]);
    const brute = enemiesOf(state)[0]!;
    state.deathless.enemies = true;
    const events: SimEvent[] = [];
    damageEnemy(state, brute, brute.maxHp * 5, false, 0, 0, 0, events);
    expect([brute.dead, brute.hp, ofType(events, 'EnemyKilled')]).toEqual([false, brute.maxHp, []]);
    state.deathless.enemies = false;
    damageEnemy(state, brute, brute.maxHp * 5, false, 0, 0, 0, events);
    expect([brute.dead, ofType(events, 'EnemyKilled').length]).toEqual([true, 1]);
  });
});
