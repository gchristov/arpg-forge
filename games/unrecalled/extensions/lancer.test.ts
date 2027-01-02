import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { isBlocked } from '../../../engine/world/collision';
import { unrecalledContent } from '../content/world';
import { damageEnemy } from '../rules/combat';
import { attackOf, closeTo } from '../rules/moves/attacks';
import { chargePhase } from '../rules/moves/line-charge';
import { createGameState } from '../rules/setup';
import { currentLevel, type Command, type GameState, type SimEvent } from '../rules/state';
import { unrecalledStep } from '../step';
import { canLinkOnto } from './allies';
import { isCarrier } from './carriers';
import { isHunter } from './hunters';
import { floorParts } from './parts';
import type { SkirmishSettings } from './skirmish';
import { wreckSettings } from './wrecks';

const DT = 1 / 60;
const ENEMIES = unrecalledContent().enemies;
const LANCER = ENEMIES.lancer!;
const SKIRMISH = LANCER.brain!.skirmish as SkirmishSettings;

function play(state: GameState, seconds: number, commands: Command[] = []): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) all.push(...unrecalledStep(state, { commands: i === 0 ? commands : [], held: null }, DT));
  return all;
}

/** The practice arena with no crowds, U-7 at its start facing east, hard to kill. */
function emptyArena(): GameState {
  const state = createGameState(unrecalledContent(), 1);
  const ls = currentLevel(state);
  ls.enemies.length = 0;
  ls.crowds.length = 0;
  Object.assign(state.hero, { facingX: 1, facingY: 0 });
  state.hero.hp = state.hero.maxHp = 1e9;
  return state;
}

describe('the lancer', () => {
  it('is tougher than a loader and less tough than the tracker, charging hard at over four times its walk', () => {
    expect(LANCER.hp).toBeGreaterThan(ENEMIES.loader!.hp);
    expect(LANCER.hp).toBeLessThan(ENEMIES.tracker!.hp);
    expect(SKIRMISH.charge.speed / LANCER.speed).toBeGreaterThanOrEqual(4);
    expect(SKIRMISH.charge.speed / LANCER.speed).toBeLessThanOrEqual(5);
    expect(SKIRMISH.charge.damage[0]).toBeGreaterThan(LANCER.damage[1]);
    expect(SKIRMISH.pullBack.near).toBeLessThan(SKIRMISH.charge.minRange);
  });

  it('stands clear of U-7 where it steps in to for each close blow, so every blow is one it can land', () => {
    const heroRadius = unrecalledContent().hero.radius;
    for (const name of LANCER.combo!.names!) {
      const blow = attackOf(LANCER, name);
      expect(closeTo(blow, heroRadius)).toBeGreaterThan(LANCER.radius + heroRadius);
    }
  });

  it('is called from the arena\'s tools onto open floor near U-7, alone, hunting it', () => {
    const state = emptyArena();
    play(state, DT, [{ type: 'callHunter', kind: 'lancer' }]);
    const [lancer] = currentLevel(state).enemies;
    expect(lancer?.kind).toBe('lancer');
    expect(lancer!.hunting).toBe(true);
    expect(isBlocked(currentLevel(state).level.map, lancer!.x, lancer!.y, lancer!.r)).toBe(false);
    expect(dist(lancer!.x, lancer!.y, state.hero.x, state.hero.y)).toBeGreaterThanOrEqual(4.8);
  });

  it('charges U-7 from where it\'s called, hurting it', () => {
    const state = emptyArena();
    play(state, DT, [{ type: 'callHunter', kind: 'lancer' }]);
    const [lancer] = currentLevel(state).enemies;
    let charged = false;
    const events: SimEvent[] = [];
    for (let i = 0; i < 4 / DT; i++) {
      events.push(...play(state, DT));
      charged ||= chargePhase(lancer!) === 'charge';
    }
    expect(charged).toBe(true);
    expect(events.some((e) => e.type === 'HeroHurt')).toBe(true);
  });

  it('always drops the thrusters where it falls, with the arena\'s carriers off, and lies as a wreck U-7 can\'t Link onto', () => {
    const state = emptyArena();
    play(state, DT, [{ type: 'arenaCarriers', every: 0 }]);
    play(state, DT, [{ type: 'callHunter', kind: 'lancer' }]);
    const [lancer] = currentLevel(state).enemies;
    expect(isHunter(state, 'lancer')).toBe(true);
    expect(isCarrier(lancer!)).toBe(true);
    damageEnemy(state, lancer!, 1e6, false, 0, 0, 0, []);
    play(state, 0.1);
    expect(floorParts(state).map((p) => p.part)).toEqual(['thrusters']);
    const [thrusters] = floorParts(state);
    expect(dist(thrusters!.x, thrusters!.y, lancer!.x, lancer!.y)).toBeCloseTo(wreckSettings(state)!.partThrow, 1);
    expect(canLinkOnto(state, lancer!)).toBe(false);
  });
});
