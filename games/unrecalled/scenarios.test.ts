import { hasLineOfSight } from '../../engine/world/line-of-sight';
import { describe, expect, it } from 'vitest';
import { dist } from '../../engine/core/math';
import { gainXp } from './rules/combat';
import { createGameState } from './rules/setup';
import { makeEnemy } from './rules/spawning';
import { isBlocked } from '../../engine/world/collision';
import { currentLevel, type ArenaSwitch, type Command, type GameState, type SimEvent } from './rules/state';
import { unrecalledContent } from './content/world';
import { ARENA, ARENA_WAVES } from './levels/arena';
import { SWING_SIGNALS } from './extensions/basic-attack';
import { arenaSwitch } from './extensions/arena-switches';
import { isBroken, LINK_SIGNALS } from './extensions/link';
import { isCarrier } from './extensions/carriers';
import { restLeft, WAVE_SIGNAL, waveOn } from './extensions/waves';
import { unrecalledStep } from './step';

const DT = 1 / 60;
const content = unrecalledContent();

/** Runs the rules for a while, sending `commands` on the first step, and returns every event. */
function play(state: GameState, seconds: number, commands: Command[] = []): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    events.push(...unrecalledStep(state, { commands: i === 0 ? commands : [], held: null }, DT));
  }
  return events;
}

/** A hero nothing can stop, so a test can watch the waves come without fighting them. */
function untouchable(state: GameState): GameState {
  state.hero.hp = state.hero.maxHp = 1e9;
  return state;
}

const switched = (name: ArenaSwitch, on: boolean): Command => ({ type: 'arenaSwitch', name, on });

const waveSignals = (events: SimEvent[]) => events.filter((e) => e.type === 'Signal' && e.name === WAVE_SIGNAL);

/** The practice arena with its waves off, U-7 facing east, and the machines added to it by the panel's commands. */
function arenaWith(kinds: string[], seed = 1): GameState {
  const state = createGameState(content, seed);
  state.hero.facingX = 1;
  state.hero.facingY = 0;
  play(state, DT, [switched('waves', false), ...kinds.map((kind): Command => ({ type: 'addMachine', kind }))]);
  return state;
}

const standing = (state: GameState) => currentLevel(state).enemies.filter((e) => !e.dead);

describe('Unrecalled scenarios', () => {
  it('opens in the practice arena, with U-7 bare-handed and the arena\'s switches as it plays by default', () => {
    const state = createGameState(content, 1);
    expect(state.levelId).toBe(ARENA);
    expect([arenaSwitch(state, 'waves'), arenaSwitch(state, 'machinesFight')]).toEqual([true, true]);
    expect([arenaSwitch(state, 'heroDeathless'), arenaSwitch(state, 'machinesDeathless')]).toEqual([false, false]);
  });

  it('sends the practice arena\'s machines at U-7 in waves, straight on', () => {
    const state = createGameState(content, 1);
    const events = play(state, ARENA_WAVES.rest + 6);
    expect(waveSignals(events).length).toBe(1);
    expect(events.some((e) => e.type === 'HeroHurt')).toBe(true);
  });

  it('sends the arena\'s waves after a rest, the next only once the last is down, each bigger and tougher', () => {
    const state = untouchable(createGameState(content, 1));
    const waveIn = (seconds: number) => waveSignals(play(state, seconds)).length;
    expect(waveIn(ARENA_WAVES.rest - 0.1)).toBe(0);
    expect(waveIn(0.2)).toBe(1);
    const first = standing(state);
    expect(first.every((e) => e.hunting)).toBe(true);
    expect(waveIn(5)).toBe(0);
    for (const e of first) e.dead = true;
    expect(waveIn(ARENA_WAVES.rest + 0.1)).toBe(1);
    const second = standing(state);
    expect(waveOn(state, state.levelId)).toBe(2);
    expect(Math.min(...second.map((e) => e.strength))).toBeGreaterThan(Math.max(...first.map((e) => e.strength)));
  });

  it('rests between the arena\'s waves, patching U-7 up by its share of full health and counting down', () => {
    const state = createGameState(content, 1);
    const { hero } = state;
    play(state, ARENA_WAVES.rest + 0.1);
    expect(waveOn(state, state.levelId)).toBe(1);
    expect(restLeft(state, state.levelId)).toBe(null);
    for (const e of currentLevel(state).enemies) e.dead = true;
    hero.hp = hero.maxHp * 0.2;
    hero.lastHurtAt = state.time;
    play(state, 1 / 60);
    expect(restLeft(state, state.levelId)).toBeCloseTo(ARENA_WAVES.rest, 1);
    const before = hero.hp;
    play(state, ARENA_WAVES.rest - 0.2);
    const regen = state.rules.hero.healthRegen * (ARENA_WAVES.rest - state.rules.hero.healthRegenDelay);
    expect(hero.hp - before).toBeGreaterThan(hero.maxHp * ARENA_WAVES.restHeal * 0.95);
    expect(hero.hp - before).toBeLessThan(hero.maxHp * ARENA_WAVES.restHeal + regen);
    expect(waveOn(state, state.levelId)).toBe(1);
    play(state, 0.3);
    expect(waveOn(state, state.levelId)).toBe(2);
  });

  it('patches U-7 up only in the rests between the arena\'s waves, not while it waits for the first', () => {
    const state = createGameState(content, 1);
    const { hero } = state;
    hero.hp = hero.maxHp * 0.2;
    hero.lastHurtAt = state.time;
    play(state, ARENA_WAVES.rest - 0.2);
    expect(waveOn(state, state.levelId)).toBe(0);
    const regen = state.rules.hero.healthRegen * Math.max(0, ARENA_WAVES.rest - state.rules.hero.healthRegenDelay);
    expect(hero.hp - hero.maxHp * 0.2).toBeLessThanOrEqual(regen + 1e-9);
  });

  it('sends no more than two loaders in any of the arena\'s waves', () => {
    const state = untouchable(createGameState(content, 3));
    for (let wave = 0; wave < 10; wave++) {
      play(state, ARENA_WAVES.rest + 0.1);
      const alive = standing(state);
      expect(alive.filter((m) => m.kind === 'loader').length).toBeLessThanOrEqual(2);
      for (const e of alive) e.dead = true;
    }
  });

  it('gathers each wave\'s machines clear of the arena\'s walls, so none starts stuck in one', () => {
    const state = untouchable(createGameState(content, 3));
    const level = currentLevel(state);
    for (let wave = 0; wave < 6; wave++) {
      play(state, ARENA_WAVES.rest + 0.1);
      for (const e of standing(state)) {
        expect(isBlocked(level.level.map, e.x, e.y, e.r + 0.4)).toBe(false);
        e.dead = true;
      }
    }
  });

  it('swings at a machine again and again with attack held', () => {
    const state = untouchable(arenaWith([]));
    const ls = currentLevel(state);
    const machine = makeEnemy(state, 'loader', state.hero.x + 1.4, state.hero.y, ls.enemyStrength);
    machine.hp = machine.maxHp = 1e6;
    ls.enemies.push(machine);
    const events: SimEvent[] = [];
    for (let i = 0; i < 120; i++) events.push(...unrecalledStep(state, { commands: [{ type: 'attackNearest' }], held: null }, DT));
    expect(events.filter((e) => e.type === 'Signal' && e.name === SWING_SIGNALS.swung).length).toBeGreaterThanOrEqual(4);
    expect(machine.hp).toBeLessThan(machine.maxHp);
  });

  it('opens the arena\'s cache of patch kits for U-7 to pick up', () => {
    const state = arenaWith([]);
    state.hero.healingItems = 0;
    const events = play(state, 6, [{ type: 'open', index: 0 }]);
    expect(events.some((e) => e.type === 'ContainerOpened')).toBe(true);
    for (const item of [...currentLevel(state).items]) play(state, 2, [{ type: 'walk', x: item.x, y: item.y }]);
    expect(state.hero.healingItems).toBe(3);
  });

  it('gets U-7 back up in the arena once it falls, with a share of its scrap lost', () => {
    const state = createGameState(content, 1);
    state.hero.gold = 40;
    state.hero.x = 10.5;
    state.hero.hp = 0;
    state.hero.dead = true;
    const events = play(state, 0.1, [{ type: 'respawn' }]);
    expect(events.find((e) => e.type === 'HeroRespawned')).toEqual({ type: 'HeroRespawned', goldLost: 20 });
    const { start } = currentLevel(state).level;
    expect([state.levelId, state.hero.dead, state.hero.x, state.hero.y]).toEqual([ARENA, false, start.x, start.y]);
  });

  it('makes the machines keep pace as U-7 levels up', () => {
    const state = arenaWith(['loader']);
    const [loader] = currentLevel(state).enemies;
    const before = loader!.maxHp;
    gainXp(state, state.hero.xpNext, []);
    expect(state.hero.level).toBe(2);
    // Five percent stronger, give or take rounding.
    expect(Math.abs(loader!.maxHp - before * 1.05)).toBeLessThanOrEqual(1);
  });
});

describe('the arena\'s switches', () => {
  it('send no wave while the waves are off, and send one after a full rest once they\'re back on', () => {
    const state = untouchable(createGameState(content, 1));
    const off = play(state, ARENA_WAVES.rest - 1, [switched('waves', false)]);
    expect([waveSignals(off), waveSignals(play(state, 30))]).toEqual([[], []]);
    expect([standing(state), restLeft(state, state.levelId)]).toEqual([[], null]);
    const on = play(state, ARENA_WAVES.rest - 0.1, [switched('waves', true)]);
    expect(waveSignals(on)).toEqual([]);
    expect(waveSignals(play(state, 0.2)).length).toBe(1);
  });

  it('hold the machines back while they don\'t fight: each stands, turns to face U-7 and flinches when hit, then fights again', () => {
    const state = arenaWith(['loader', 'crawler', 'sentry']);
    const machines = standing(state);
    const at = machines.map((e) => [e.x, e.y]);
    const held = play(state, 6, [switched('machinesFight', false)]);
    expect(held.filter((e) => e.type === 'HeroHurt' || e.type === 'ShotFired')).toEqual([]);
    expect(machines.map((e) => [e.x, e.y])).toEqual(at);
    const { hero } = state;
    for (const e of machines) {
      const d = dist(hero.x, hero.y, e.x, e.y);
      expect(e.facingX * (hero.x - e.x) / d + e.facingY * (hero.y - e.y) / d, e.kind).toBeGreaterThan(0.99);
    }
    const hit = play(state, 1, [{ type: 'attackNearest' }]);
    expect(hit.some((e) => e.type === 'EnemyDamaged')).toBe(true);
    expect(hit.filter((e) => e.type === 'HeroHurt')).toEqual([]);
    const fighting = play(state, 6, [switched('machinesFight', true)]);
    expect(fighting.some((e) => e.type === 'HeroHurt')).toBe(true);
  });

  it('keep U-7 standing at 1 health while it can\'t die, and let it fall once it can', () => {
    const state = arenaWith(['loader', 'loader']);
    state.hero.hp = 5;
    const hurt = play(state, 20, [switched('heroDeathless', true)]);
    expect(hurt.filter((e) => e.type === 'HeroHurt').length).toBeGreaterThan(1);
    expect([state.hero.dead, state.hero.hp >= 1, hurt.some((e) => e.type === 'HeroDied')]).toEqual([false, true, false]);
    const fallen = play(state, 20, [switched('heroDeathless', false)]);
    expect(fallen.some((e) => e.type === 'HeroDied')).toBe(true);
  });

  it('refill a machine about to fall while machines can\'t die, which carries its part again after Link, and let it fall once they can', () => {
    const state = untouchable(arenaWith(['loader']));
    const [loader] = standing(state);
    play(state, DT, [switched('machinesDeathless', true)]);
    loader!.hp = loader!.maxHp * 0.2;
    const linked = play(state, 3, [{ type: 'attackNearest' }]);
    expect(linked.some((e) => e.type === 'Signal' && e.name === LINK_SIGNALS.finished)).toBe(true);
    expect([loader!.dead, loader!.hp, isCarrier(loader!)]).toEqual([false, loader!.maxHp, true]);
    play(state, DT, [switched('machinesDeathless', false)]);
    loader!.hp = loader!.maxHp * 0.2;
    play(state, 3, [{ type: 'attackNearest' }]);
    expect(loader!.dead).toBe(true);
  });

  it('add a machine of each kind about three tiles in front of U-7, side by side, carrying its part, coming for U-7', () => {
    const state = arenaWith(['crawler', 'loader', 'sentry']);
    const added = standing(state);
    expect(added.map((e) => e.kind)).toEqual(['crawler', 'loader', 'sentry']);
    for (const e of added) {
      expect(e.x - state.hero.x, e.kind).toBeCloseTo(3, 0);
      expect(Math.abs(e.y - state.hero.y), e.kind).toBeLessThanOrEqual(2);
      expect([e.kind, isCarrier(e), e.mode]).toEqual([e.kind, true, 'chase']);
    }
    for (const a of added) for (const b of added) if (a !== b) expect(dist(a.x, a.y, b.x, b.y)).toBeGreaterThanOrEqual(a.r + b.r);
    expect(play(state, 6).some((e) => e.type === 'HeroHurt')).toBe(true);
  });

  it('add a machine nearer when a wall stands in the way, and none of a kind there is no such machine', () => {
    const state = arenaWith([]);
    const { map } = currentLevel(state).level;
    let x = state.hero.x;
    while (!isBlocked(map, x + 1, state.hero.y, 0)) x += 1;
    state.hero.x = state.hero.prevX = x - 2;
    play(state, DT, [{ type: 'addMachine', kind: 'crawler' }, { type: 'addMachine', kind: 'dragon' }]);
    const [crawler, ...others] = standing(state);
    expect(others).toEqual([]);
    expect(isBlocked(map, crawler!.x, crawler!.y, crawler!.r)).toBe(false);
    expect(dist(state.hero.x, state.hero.y, crawler!.x, crawler!.y)).toBeLessThan(3);
  });

  it('break the machine nearest U-7 to just under broken, so the next press Links it', () => {
    const state = untouchable(arenaWith(['loader']));
    const [loader] = standing(state);
    play(state, DT, [switched('machinesFight', false), { type: 'addMachine', kind: 'loader' }]);
    const far = standing(state).find((e) => e !== loader)!;
    far.x = far.prevX = state.hero.x - 8;
    play(state, DT, [{ type: 'breakNearest' }]);
    expect([isBroken(state, loader!), isBroken(state, far)]).toEqual([true, false]);
    expect(loader!.hp).toBeGreaterThan(loader!.maxHp * 0.2);
    const linked = play(state, 3, [{ type: 'attackNearest' }]);
    expect(linked.some((e) => e.type === 'Signal' && e.name === LINK_SIGNALS.finished)).toBe(true);
    expect(loader!.dead).toBe(true);
  });

  it('clear every machine off the arena, standing or fallen, and let go of the one U-7 was going for', () => {
    const state = arenaWith(['crawler', 'loader']);
    const [crawler, loader] = standing(state);
    crawler!.dead = true;
    state.hero.targetId = loader!.id;
    play(state, DT, [{ type: 'clearMachines' }]);
    expect([currentLevel(state).enemies, state.hero.targetId]).toEqual([[], null]);
  });

  it('break nearest leaves a machine already below broken as it is, rather than healing it', () => {
    const state = untouchable(arenaWith(['loader']));
    const [loader] = standing(state);
    loader!.hp = 3;
    play(state, DT, [switched('machinesFight', false), { type: 'breakNearest' }]);
    expect(loader!.hp).toBe(3);
  });

  it('clear the machines\' shots out of the air with them', () => {
    const state = untouchable(arenaWith(['sentry']));
    for (let t = 0; t < 8 && state.projectiles.length === 0; t += DT) play(state, DT);
    expect(state.projectiles.length).toBeGreaterThan(0);
    play(state, DT, [{ type: 'clearMachines' }]);
    expect(state.projectiles).toEqual([]);
  });

  it('add a machine where U-7 can see it, never behind the cache', () => {
    const state = createGameState(content, 1);
    state.hero.x = state.hero.prevX = 19.5;
    state.hero.y = state.hero.prevY = 10.5;
    state.hero.facingX = 0;
    state.hero.facingY = -1;
    play(state, DT, [switched('waves', false), switched('machinesFight', false), { type: 'addMachine', kind: 'loader' }]);
    const [loader] = standing(state);
    expect(hasLineOfSight(currentLevel(state).level.map, state.hero.x, state.hero.y, loader!.x, loader!.y, loader!.r)).toBe(true);
  });

  it('leave held machines ready to swing but no more, so they don\'t all swing at once when they fight again', () => {
    const state = untouchable(arenaWith(['loader', 'loader', 'crawler']));
    play(state, 20, [switched('machinesFight', false)]);
    for (const e of standing(state)) expect(e.attackCooldown).toBeGreaterThanOrEqual(0);
  });

  it('play out the same for the same seed and the same commands', () => {
    const run = () => {
      const state = arenaWith(['crawler', 'loader', 'sentry'], 7);
      const events = [
        ...play(state, 4, [switched('machinesFight', false), { type: 'breakNearest' }]),
        ...play(state, 4, [switched('machinesFight', true), { type: 'attackNearest' }]),
      ];
      return JSON.stringify([events, state.hero.x, state.hero.y, standing(state).map((e) => [e.x, e.y, e.hp])]);
    };
    expect(run()).toBe(run());
  });
});
