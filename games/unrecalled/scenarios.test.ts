import { hasLineOfSight } from '../../engine/world/line-of-sight';
import { describe, expect, it } from 'vitest';
import { dist } from '../../engine/core/math';
import { gainXp } from './rules/combat';
import { enemyDamage } from './rules/enemy-strength';
import { createGameState } from './rules/setup';
import { makeEnemy } from './rules/spawning';
import { isBlocked } from '../../engine/world/collision';
import { currentLevel, type ArenaSwitch, type Command, type GameState, type SimEvent } from './rules/state';
import { unrecalledContent } from './content/world';
import { ARENA } from './levels/arena';
import { SWING_SIGNALS } from './extensions/basic-attack';
import { arenaSwitch } from './extensions/arena-switches';
import { isBroken, LINK_SIGNALS } from './extensions/link';
import { isCarrier, partCarried } from './extensions/carriers';
import { floorParts, PART_SIGNALS, wears } from './extensions/parts';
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

/** A hero nothing can stop, so a test can watch machines without fighting them. */
function untouchable(state: GameState): GameState {
  state.hero.hp = state.hero.maxHp = 1e9;
  return state;
}

const switched = (name: ArenaSwitch, on: boolean): Command => ({ type: 'arenaSwitch', name, on });

/** The practice arena, U-7 facing east, and the machines added to it by the panel's commands, all carrying parts. */
function arenaWith(kinds: string[], seed = 1): GameState {
  const state = createGameState(content, seed);
  state.hero.facingX = 1;
  state.hero.facingY = 0;
  play(state, DT, [{ type: 'arenaCarriers', every: 1 }, ...kinds.map((kind): Command => ({ type: 'addMachine', kind }))]);
  return state;
}

const standing = (state: GameState) => currentLevel(state).enemies.filter((e) => !e.dead);

describe('Unrecalled scenarios', () => {
  it('opens in the practice arena, with U-7 bare-handed and the arena\'s switches as it plays by default', () => {
    const state = createGameState(content, 1);
    expect(state.levelId).toBe(ARENA);
    expect(arenaSwitch(state, 'machinesFight')).toBe(true);
    expect([arenaSwitch(state, 'heroDeathless'), arenaSwitch(state, 'machinesDeathless')]).toEqual([false, false]);
  });

  it('swings at a machine again and again with attack held', () => {
    const state = untouchable(arenaWith([]));
    const ls = currentLevel(state);
    const machine = makeEnemy(state, 'loader', state.hero.x + 1.4, state.hero.y, ls.enemyStrength);
    machine.hp = machine.maxHp = 1e6;
    ls.enemies.push(machine);
    const events: SimEvent[] = [];
    // Three seconds: the whole combo, the slam's long swing included, and the start of the next.
    for (let i = 0; i < 180; i++) events.push(...unrecalledStep(state, { commands: [{ type: 'attackNearest' }], held: null }, DT));
    expect(events.filter((e) => e.type === 'Signal' && e.name === SWING_SIGNALS.swung).length).toBeGreaterThanOrEqual(4);
    expect(machine.hp).toBeLessThan(machine.maxHp);
  });

  it.each(['thrusters', 'plasmaBlade'] as const)('Links a carrier of the %s, drops them past it, and wears them once U-7 walks over, gaining the dash or the full combo', (carried) => {
    // The first seed whose loader carries this part.
    const seed = Array.from({ length: 20 }, (_, k) => k + 1).find((k) => partCarried(standing(arenaWith(['loader'], k))[0]!) === carried)!;
    const state = untouchable(arenaWith(['loader'], seed));
    const [loader] = standing(state);
    play(state, DT, [switched('machinesFight', false)]);
    loader!.hp = loader!.maxHp * 0.2;
    const linked = play(state, 3, [{ type: 'attackNearest' }]);
    expect(linked.some((e) => e.type === 'Signal' && e.name === PART_SIGNALS.dropped)).toBe(true);
    expect([loader!.dead, wears(state, carried)]).toEqual([true, false]);
    const [part] = floorParts(state);
    const picked = play(state, 3, [{ type: 'walk', x: part!.x, y: part!.y }]);
    expect(picked.filter((e) => e.type === 'Signal' && e.name === PART_SIGNALS.worn).map((e) => e.type === 'Signal' && e.kind)).toEqual([carried]);
    expect([wears(state, carried), floorParts(state)]).toEqual([true, []]);
    if (carried === 'thrusters') {
      expect(play(state, 0.4, [{ type: 'move', name: 'dash' }]).some((e) => e.type === 'Signal' && e.name === 'dashed')).toBe(true);
    } else {
      const ls = currentLevel(state);
      const machine = makeEnemy(state, 'loader', state.hero.x + 1.4, state.hero.y, ls.enemyStrength);
      machine.hp = machine.maxHp = 1e6;
      ls.enemies.push(machine);
      const events: SimEvent[] = [];
      for (let i = 0; i < 240; i++) events.push(...unrecalledStep(state, { commands: [{ type: 'attackNearest' }], held: null }, DT));
      const kinds = events.flatMap((e) => (e.type === 'Signal' && e.name === SWING_SIGNALS.swung ? [e.kind] : []));
      expect(kinds.slice(0, 5)).toEqual(['punch', 'hook', 'slashA', 'sweepB', 'slam']);
    }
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

  it('opens on an empty floor, where no machine ever comes on its own', () => {
    const state = untouchable(createGameState(content, 1));
    const events = play(state, 120);
    expect(state.time).toBeCloseTo(120);
    expect([currentLevel(state).enemies, events.filter((e) => e.type === 'HeroHurt')]).toEqual([[], []]);
  });

  it('makes the machines keep pace as U-7 levels up', () => {
    const state = arenaWith(['loader']);
    const [loader] = currentLevel(state).enemies;
    const before = loader!.maxHp;
    gainXp(state, state.hero.xpNext, []);
    expect(state.hero.level).toBe(2);
    // A fifth stronger, give or take rounding.
    expect(Math.abs(loader!.maxHp - before * 1.2)).toBeLessThanOrEqual(1);
  });

  it('adds machines a fifth stronger for each level U-7 has gained, U-7 itself growing a little more', () => {
    const loaderAt = (level: number) => {
      const state = arenaWith([]);
      play(state, DT, [{ type: 'shiftHeroLevel', by: level - 1 }, { type: 'addMachine', kind: 'loader' }]);
      const [loader] = standing(state);
      return { hero: state.hero, loader: loader!, hits: [enemyDamage(state, loader!, 12), enemyDamage(state, loader!, 18)] };
    };
    const one = loaderAt(1);
    expect([one.loader.maxHp, one.hits, one.hero.maxHp, one.hero.damage]).toEqual([60, [12, 18], 100, [5, 9]]);
    const five = loaderAt(5);
    expect([five.loader.maxHp, five.hits, five.hero.maxHp, five.hero.damage]).toEqual([108, [22, 32], 180, [13, 21]]);
    const heroDamage = (five.hero.damage[0] + five.hero.damage[1]) / (one.hero.damage[0] + one.hero.damage[1]);
    expect(heroDamage).toBeGreaterThan(five.loader.maxHp / one.loader.maxHp);
  });
});

describe('U-7\'s level, set from the Tools panel', () => {
  it('goes up as levelling would leave it, full of health, with the machines regrowing to match', () => {
    const levelled = createGameState(content, 1);
    for (let i = 0; i < 3; i++) gainXp(levelled, levelled.hero.xpNext, []);
    const state = arenaWith(['loader']);
    const [loader] = standing(state);
    loader!.hp = loader!.maxHp / 2;
    state.hero.hp = 10;
    const events = play(state, DT, [{ type: 'shiftHeroLevel', by: 3 }]);
    const { hero } = state;
    expect([hero.level, hero.maxHp, hero.hp, hero.damage, hero.xpNext, hero.xp]).toEqual([
      4, levelled.hero.maxHp, levelled.hero.maxHp, levelled.hero.damage, levelled.hero.xpNext, 0,
    ]);
    expect(events.filter((e) => e.type === 'LevelUp')).toEqual([{ type: 'LevelUp', level: 4 }]);
    expect([loader!.maxHp, loader!.hp]).toEqual([Math.round(60 * 1.6), Math.round(60 * 1.6) / 2]);
  });

  it('goes down by undoing levels, never below 1, and the machines shrink back', () => {
    const state = arenaWith(['loader']);
    const [loader] = standing(state);
    play(state, DT, [{ type: 'shiftHeroLevel', by: 2 }]);
    const down = play(state, DT, [{ type: 'shiftHeroLevel', by: -1 }]);
    const fresh = createGameState(content, 1).hero;
    const atTwo = createGameState(content, 1);
    gainXp(atTwo, atTwo.hero.xpNext, []);
    expect([state.hero.level, state.hero.maxHp, state.hero.damage, state.hero.xpNext]).toEqual([
      2, atTwo.hero.maxHp, atTwo.hero.damage, atTwo.hero.xpNext,
    ]);
    expect(down.filter((e) => e.type === 'LevelUp')).toEqual([]);
    play(state, DT, [{ type: 'shiftHeroLevel', by: -5 }]);
    expect([state.hero.level, state.hero.maxHp, state.hero.hp, state.hero.damage, state.hero.xpNext]).toEqual([
      1, fresh.maxHp, fresh.maxHp, fresh.damage, fresh.xpNext,
    ]);
    expect(loader!.maxHp).toBe(60);
  });
});

describe('the arena\'s switches', () => {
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

  it('add a group of 1, 3 or 5 of each kind in front of U-7, each in its sight and none overlapping', () => {
    for (const count of [1, 3, 5]) {
      for (const kind of ['crawler', 'loader', 'sentry']) {
        const state = arenaWith([]);
        play(state, DT, [{ type: 'addMachine', kind, count }]);
        const added = standing(state);
        const { hero } = state;
        const { map } = currentLevel(state).level;
        expect(added.length, `${count} ${kind}`).toBe(count);
        for (const e of added) {
          expect(e.x - hero.x, kind).toBeGreaterThan(0);
          expect(hasLineOfSight(map, hero.x, hero.y, e.x, e.y, e.r), kind).toBe(true);
        }
        for (const a of [hero, ...added]) {
          for (const b of added) if (a !== b) expect(dist(a.x, a.y, b.x, b.y), kind).toBeGreaterThanOrEqual(a.r + b.r);
        }
      }
    }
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

  it('decide which of 15 added machines carry their part by count: 1 in 5 to start with, then None, 1 in 5, 1 in 3 and All', () => {
    const state = createGameState(content, 1);
    const carriersAmong15 = (every: number | null) => {
      play(state, DT, [{ type: 'clearMachines' }, ...(every === null ? [] : [{ type: 'arenaCarriers', every } as Command])]);
      let carried = 0;
      for (let i = 0; i < 15; i++) {
        play(state, DT, [{ type: 'addMachine', kind: 'crawler' }]);
        carried += standing(state).filter((e) => isCarrier(e)).length;
        play(state, DT, [{ type: 'clearMachines' }]);
      }
      return carried;
    };
    expect([null, 0, 5, 3, 1].map(carriersAmong15)).toEqual([3, 0, 3, 5, 15]);
  });

  it('give one carrier in a group of three at 1 in 3', () => {
    const state = createGameState(content, 1);
    play(state, DT, [{ type: 'arenaCarriers', every: 3 }, { type: 'addMachine', kind: 'loader', count: 3 }]);
    expect(standing(state).map((e) => isCarrier(e))).toEqual([false, false, true]);
  });

  it('count afresh once the carriers are set again, leaving the machines already standing as they were', () => {
    const state = createGameState(content, 1);
    play(state, DT, [{ type: 'arenaCarriers', every: 3 }, { type: 'addMachine', kind: 'crawler', count: 2 }]);
    play(state, DT, [{ type: 'arenaCarriers', every: 3 }, { type: 'addMachine', kind: 'crawler', count: 3 }]);
    expect(standing(state).map((e) => isCarrier(e))).toEqual([false, false, false, false, true]);
    play(state, DT, [{ type: 'arenaCarriers', every: 0 }]);
    expect(standing(state).map((e) => isCarrier(e))).toEqual([false, false, false, false, true]);
  });

  it('make every standing machine a carrier once the carriers are set to All, or while machines can\'t die', () => {
    for (const command of [{ type: 'arenaCarriers', every: 1 }, switched('machinesDeathless', true)] satisfies Command[]) {
      const state = createGameState(content, 1);
      play(state, DT, [{ type: 'arenaCarriers', every: 0 }, { type: 'addMachine', kind: 'crawler', count: 3 }]);
      expect(standing(state).some((e) => isCarrier(e))).toBe(false);
      play(state, DT, [command]);
      expect(standing(state).map((e) => isCarrier(e))).toEqual([true, true, true]);
    }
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
    play(state, DT, [switched('machinesFight', false), { type: 'addMachine', kind: 'loader' }]);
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
