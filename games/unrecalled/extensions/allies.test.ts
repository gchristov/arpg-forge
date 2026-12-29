import { describe, expect, it } from 'vitest';
import { damageEnemy, hurtAlly, hurtHero } from '../rules/combat';
import { currentLevel, type Enemy, type GameState } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { arenaCommand } from './arena-switches';
import { alliesStanding, ALLY_SIGNALS, freeAllySlot, linkableWreck, raiseAlly } from './allies';
import { energyOf, energySettings } from './energy';
import { LINK_MOVE } from './link';
import { partsArena, play, signalNames, withAllies } from './parts-testing';
import { isWreck } from './wrecks';

const LINK_PRESS = { type: 'link' } as const;

/**
 * U-7 at (5.5, 5.5) with wrecks and one ally slot, among `machines` that walk as they would, after a first step that
 * fills its core; the core doesn't cool, so every spend shows.
 */
function allyArena(machines: Array<{ kind: string; x: number; y: number }>): { state: GameState; machines: Enemy[] } {
  const state = withAllies(partsArena(machines));
  for (const kind of ['brute', 'lord']) state.rules.enemies[kind] = { ...state.rules.enemies[kind]!, speed: 2.4 };
  play(state, DT);
  Object.assign(energySettings(state)!, { fightingCooling: 0, restingCooling: 0 });
  return { state, machines: [...currentLevel(state).enemies] };
}

/** Kills a machine outright, and plays a step so it lies as a wreck. */
function wreck(state: GameState, e: Enemy): Enemy {
  damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
  play(state, DT);
  return e;
}

const allies = (state: GameState) => currentLevel(state).allies;

describe('Linking onto a wreck', () => {
  it('Links with it, spends its energy, and raises the machine at full health on U-7\'s side, in place of its wreck', () => {
    const { state, machines: [dummy] } = allyArena([{ kind: 'dummy', x: 7.2, y: 5.5 }]);
    wreck(state, dummy!);
    expect(linkableWreck(state)).toBe(dummy);
    play(state, DT, [LINK_PRESS]);
    expect([state.hero.move?.name, state.hero.move?.targetId]).toEqual([LINK_MOVE, dummy!.id]);
    expect(energyOf(state).energy).toBe(100 - 35);
    const events = play(state, 2);
    expect(signalNames(events)).toContain(ALLY_SIGNALS.raised);
    const [ally] = allies(state);
    expect([ally?.kind, ally?.ally, ally?.dead, ally?.hp, ally?.x, ally?.y]).toEqual(['dummy', true, false, ally?.maxHp, 7.2, 5.5]);
    expect(currentLevel(state).enemies).not.toContain(dummy);
    expect(state.hero.move).toBeNull();
  });

  it('isn\'t offered, and does nothing, without the energy', () => {
    const { state, machines: [dummy] } = allyArena([{ kind: 'dummy', x: 7.2, y: 5.5 }]);
    wreck(state, dummy!);
    energyOf(state).energy = 30;
    expect(linkableWreck(state)).toBeNull();
    play(state, 2, [LINK_PRESS]);
    expect([allies(state), energyOf(state).energy, isWreck(dummy!)]).toEqual([[], 30, true]);
  });

  it('isn\'t offered, and does nothing, with every slot taken', () => {
    const { state, machines: [first, second] } = allyArena([{ kind: 'dummy', x: 7.2, y: 5.5 }, { kind: 'dummy', x: 5.5, y: 7.2 }]);
    raiseAlly(state, wreck(state, first!), []);
    wreck(state, second!);
    expect(freeAllySlot(state)).toBe(false);
    expect(linkableWreck(state)).toBeNull();
    play(state, 2, [LINK_PRESS]);
    expect([alliesStanding(state), energyOf(state).energy, isWreck(second!)]).toEqual([1, 100, true]);
  });

  it('isn\'t offered from further than its reach', () => {
    const { state, machines: [dummy] } = allyArena([{ kind: 'dummy', x: 10, y: 5.5 }]);
    wreck(state, dummy!);
    expect(linkableWreck(state)).toBeNull();
  });

  it('pops no part out as it rises, a carrier\'s having popped out as it died', () => {
    const { state, machines: [brute] } = allyArena([{ kind: 'brute', x: 12, y: 5.5 }]);
    const events: Parameters<typeof raiseAlly>[2] = [];
    raiseAlly(state, wreck(state, brute!), events);
    expect(signalNames(events)).not.toContain('partDropped');
  });
});

describe('an ally', () => {
  it('goes for the hostile machines it sees and hits them, its kills giving U-7 experience', () => {
    const { state, machines: [fallen, hostile] } = allyArena([{ kind: 'brute', x: 6.5, y: 7 }, { kind: 'brute', x: 6.5, y: 11 }]);
    const ally = raiseAlly(state, wreck(state, fallen!), []);
    hostile!.hp = 3;
    const xp = state.hero.xp;
    const events = play(state, 4);
    expect(hostile!.dead).toBe(true);
    expect(ofType(events, 'EnemyDamaged').some((e) => e.enemyId === hostile!.id)).toBe(true);
    expect(state.hero.xp).toBeGreaterThan(xp);
    expect(ally.dead).toBe(false);
  });

  it('follows U-7 when it has nothing to fight, keeping within a few tiles', () => {
    const { state, machines: [fallen] } = allyArena([{ kind: 'brute', x: 6.5, y: 5.5 }]);
    const ally = raiseAlly(state, wreck(state, fallen!), []);
    play(state, 4, [{ type: 'walk', x: 15.5, y: 15.5 }]);
    play(state, 2);
    expect(Math.hypot(ally.x - state.hero.x, ally.y - state.hero.y)).toBeLessThanOrEqual(3);
    expect(state.hero.x).toBeCloseTo(15.5, 0);
  });

  it('never hurts U-7, its blows nor its shots, even with U-7 standing between it and a machine', () => {
    const { state, machines: [brute, shooter, hostile] } = allyArena([
      { kind: 'brute', x: 6.2, y: 5.5 }, { kind: 'shooter', x: 3, y: 5.5 }, { kind: 'dummy', x: 9, y: 5.5 },
    ]);
    raiseAlly(state, wreck(state, brute!), []);
    raiseAlly(state, wreck(state, shooter!), []);
    const events = play(state, 6);
    expect(ofType(events, 'HeroHurt')).toEqual([]);
    expect(state.hero.hp).toBe(state.hero.maxHp);
    expect(ofType(events, 'EnemyDamaged').some((e) => e.enemyId === hostile!.id)).toBe(true);
  });

  it('is attacked by hostile machines, which go for it when it\'s nearer than U-7', () => {
    const { state, machines: [fallen, hostile] } = allyArena([{ kind: 'dummy', x: 14, y: 14 }, { kind: 'brute', x: 15, y: 15 }]);
    const ally = raiseAlly(state, wreck(state, fallen!), []);
    // Stunned, so it stands where it rose rather than walking back to U-7.
    ally.stunnedFor = 10;
    const events = play(state, 3);
    expect(ofType(events, 'EnemyDamaged').some((e) => e.enemyId === ally.id)).toBe(true);
    expect(ally.hp).toBeLessThan(ally.maxHp);
    expect(hostile!.dead).toBe(false);
  });

  it('frees its slot once destroyed, leaving no wreck, and is gone once it has faded', () => {
    const { state, machines: [dummy] } = allyArena([{ kind: 'dummy', x: 7.2, y: 5.5 }]);
    const ally = raiseAlly(state, wreck(state, dummy!), []);
    expect(freeAllySlot(state)).toBe(false);
    const events: Parameters<typeof hurtAlly>[3] = [];
    hurtAlly(state, ally, ally.hp, events);
    expect(ofType(events, 'AllyDestroyed').map((e) => e.allyId)).toEqual([ally.id]);
    expect(freeAllySlot(state)).toBe(true);
    play(state, 1.2);
    expect(allies(state)).toEqual([]);
    expect(currentLevel(state).enemies.some(isWreck)).toBe(false);
  });

  it('goes down with U-7', () => {
    const { state, machines: [dummy] } = allyArena([{ kind: 'dummy', x: 7.2, y: 5.5 }]);
    const ally = raiseAlly(state, wreck(state, dummy!), []);
    hurtHero(state, 1e6, []);
    play(state, DT);
    expect(ally.dead).toBe(true);
  });

  it('is taken off the level as the crowds are reset', () => {
    const { state, machines: [dummy] } = allyArena([{ kind: 'dummy', x: 7.2, y: 5.5 }]);
    raiseAlly(state, wreck(state, dummy!), []);
    arenaCommand(state, { type: 'resetCrowds' }, []);
    expect(allies(state)).toEqual([]);
  });
});
