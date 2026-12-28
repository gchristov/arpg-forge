import { describe, expect, it } from 'vitest';
import { dist } from '../../engine/core/math';
import { damageEnemy, gainXp } from './rules/combat';
import { enemyDamage } from './rules/enemy-strength';
import { createGameState } from './rules/setup';
import { makeEnemy } from './rules/spawning';
import { currentLevel, type ArenaSwitch, type Command, type GameState, type SimEvent } from './rules/state';
import { unrecalledContent } from './content/world';
import { ARENA } from './levels/arena';
import { SWING_SIGNALS } from './extensions/basic-attack';
import { isBroken, LINK_SIGNALS } from './extensions/link';
import { isCarrier, partCarried } from './extensions/carriers';
import { floorParts, PART_SIGNALS, wears } from './extensions/parts';
import { unrecalledStep } from './step';
import { wreckSettings } from './extensions/wrecks';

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

/** Puts machines of `kinds` in a row three tiles east of U-7, side by side, coming for it. */
function place(state: GameState, kinds: string[]): void {
  const ls = currentLevel(state);
  kinds.forEach((kind, i) => {
    const machine = makeEnemy(state, kind, state.hero.x + 3, state.hero.y + i, ls.enemyStrength);
    machine.mode = 'chase';
    ls.enemies.push(machine);
  });
}

/** The practice arena without its crowds, U-7 facing east, and machines of `kinds` placed in front of it, all carrying parts. */
function arenaWith(kinds: string[], seed = 1): GameState {
  const state = createGameState(content, seed);
  const ls = currentLevel(state);
  ls.enemies.length = 0;
  ls.crowds.length = 0;
  state.hero.facingX = 1;
  state.hero.facingY = 0;
  place(state, kinds);
  play(state, DT, [{ type: 'arenaCarriers', every: 1 }]);
  return state;
}

const standing = (state: GameState) => currentLevel(state).enemies.filter((e) => !e.dead);

describe('Unrecalled scenarios', () => {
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

  it('opens in the practice arena with its crowds of machines, U-7 standing where none of them notices it', () => {
    const state = untouchable(createGameState(content, 1));
    expect(state.levelId).toBe(ARENA);
    const ls = currentLevel(state);
    expect(ls.crowds.map((c) => [c.id, c.members.length])).toEqual([['nest', 3], ['pack', 9], ['mixed', 5], ['pair', 2]]);
    expect(ls.enemies.length).toBe(19);
    const events = play(state, 60);
    expect(events.filter((e) => e.type === 'EnemyAlerted' || e.type === 'HeroHurt')).toEqual([]);
  });

  it('adds machines stronger for each level U-7 has gained, U-7 itself growing a little more', () => {
    const loaderAt = (level: number) => {
      const state = arenaWith([]);
      play(state, DT, [{ type: 'shiftHeroLevel', by: level - 1 }]);
      place(state, ['loader']);
      const [loader] = standing(state);
      return { hero: state.hero, loader: loader!, hits: [enemyDamage(state, loader!, 12), enemyDamage(state, loader!, 18)] };
    };
    const one = loaderAt(1);
    const five = loaderAt(5);
    expect(five.loader.maxHp).toBeGreaterThan(one.loader.maxHp);
    expect(five.hits[0]).toBeGreaterThan(one.hits[0]!);
    expect(five.hero.maxHp).toBeGreaterThan(one.hero.maxHp);
    const heroDamage = (five.hero.damage[0] + five.hero.damage[1]) / (one.hero.damage[0] + one.hero.damage[1]);
    expect(heroDamage).toBeGreaterThan(five.loader.maxHp / one.loader.maxHp);
  });
});

describe('the arena\'s crowds', () => {
  /** The arena with U-7 walked up beside its pair of crawlers, which come for it, one of them hurt. */
  function besideThePair() {
    const state = untouchable(createGameState(content, 1));
    const ls = currentLevel(state);
    const pair = ls.crowds.find((c) => c.id === 'pair')!;
    const crawlers = ls.enemies.filter((e) => pair.members.includes(e.id));
    const east = Math.max(...pair.spawns.map((s) => s.x));
    const { y } = pair.spawns[0]!;
    state.hero.x = state.hero.prevX = east + 3;
    state.hero.y = state.hero.prevY = y;
    play(state, 0.5);
    expect(crawlers.map((e) => e.mode)).toEqual(['chase', 'chase']);
    crawlers[0]!.hp = crawlers[0]!.maxHp / 2;
    return { state, crawlers, east, y };
  }

  it('give up once U-7 runs past their leash, walk home and heal to full', () => {
    const { state, crawlers, east, y } = besideThePair();
    const leash = state.rules.leash.distance;
    const ran = play(state, 6, [{ type: 'walk', x: east + leash + 4, y }]);
    expect(ran.filter((e) => e.type === 'EnemyGaveUp').map((e) => e.type === 'EnemyGaveUp' && e.enemyId).sort()).toEqual(crawlers.map((e) => e.id).sort());
    play(state, 10);
    for (const e of crawlers) {
      expect([e.mode, e.hp]).toEqual(['idle', e.maxHp]);
      expect(dist(e.x, e.y, e.homeX, e.homeY)).toBeLessThan(2.5 * Math.SQRT2 + 0.5);
    }
  });

  it('come back at their spots once wiped out, after the wait and once U-7 is off them, the other crowds left as they are', () => {
    const { state, crawlers } = besideThePair();
    const ls = currentLevel(state);
    const others = ls.enemies.filter((e) => !crawlers.includes(e)).map((e) => e.id);
    const pair = ls.crowds.find((c) => c.id === 'pair')!;
    for (const e of crawlers) damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
    const { seconds, clearance } = state.rules.crowdReturn!;
    const spot = pair.spawns[0]!;
    state.hero.x = state.hero.prevX = spot.x + clearance - 1;
    state.hero.y = state.hero.prevY = spot.y;
    const wrecksGone = wreckSettings(state)!.seconds + 1;
    expect(play(state, wrecksGone + seconds + 5).filter((e) => e.type === 'EnemySpawned')).toEqual([]);
    play(state, DT, [{ type: 'walk', x: spot.x + clearance + 6, y: spot.y }]);
    const back = play(state, 4).filter((e) => e.type === 'EnemySpawned');
    expect(back.map((e) => e.type === 'EnemySpawned' && [e.x, e.y])).toEqual(pair.spawns.map((s) => [s.x, s.y]));
    expect(pair.members.map((id) => standing(state).some((e) => e.id === id))).toEqual([true, true]);
    expect(standing(state).filter((e) => others.includes(e.id)).length).toBe(others.length);
  });

  it('keep chasing U-7 while it stays within their leash', () => {
    const { state, crawlers, east, y } = besideThePair();
    const events = play(state, 6, [{ type: 'walk', x: east + state.rules.leash.distance - 3, y }]);
    expect(events.filter((e) => e.type === 'EnemyGaveUp')).toEqual([]);
    expect(crawlers.map((e) => e.mode)).toEqual(['chase', 'chase']);
    expect(events.some((e) => e.type === 'HeroHurt')).toBe(true);
  });
});

describe('U-7\'s level, set from the Tools panel', () => {
  it('goes up as levelling would leave it, full of health, with the machines regrowing to match', () => {
    const levelled = createGameState(content, 1);
    for (let i = 0; i < 3; i++) gainXp(levelled, levelled.hero.xpNext, []);
    const state = arenaWith(['loader']);
    const [loader] = standing(state);
    const before = loader!.maxHp;
    loader!.hp = loader!.maxHp / 2;
    state.hero.hp = 10;
    const events = play(state, DT, [{ type: 'shiftHeroLevel', by: 3 }]);
    const { hero } = state;
    expect([hero.level, hero.maxHp, hero.hp, hero.damage, hero.xpNext, hero.xp]).toEqual([
      4, levelled.hero.maxHp, levelled.hero.maxHp, levelled.hero.damage, levelled.hero.xpNext, 0,
    ]);
    expect(events.filter((e) => e.type === 'LevelUp')).toEqual([{ type: 'LevelUp', level: 4 }]);
    expect(loader!.maxHp).toBeGreaterThan(before);
    expect(loader!.hp).toBe(loader!.maxHp / 2);
  });

  it('goes down by undoing levels, never below 1, and the machines shrink back', () => {
    const state = arenaWith(['loader']);
    const [loader] = standing(state);
    const before = loader!.maxHp;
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
    expect(loader!.maxHp).toBe(before);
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

  it('decide which of 15 machines carry their part by count: None, 1 in 5, 1 in 3 and All', () => {
    const state = arenaWith([]);
    const carriersAmong15 = (every: number) => {
      play(state, DT, [{ type: 'arenaCarriers', every }]);
      let carried = 0;
      for (let i = 0; i < 15; i++) {
        place(state, ['crawler']);
        play(state, DT);
        carried += standing(state).filter((e) => isCarrier(e)).length;
        currentLevel(state).enemies.length = 0;
      }
      return carried;
    };
    expect([0, 5, 3, 1].map(carriersAmong15)).toEqual([0, 3, 5, 15]);
  });

  it('count afresh once the carriers are set again, leaving the machines already standing as they were', () => {
    const state = arenaWith([]);
    place(state, ['crawler', 'crawler']);
    play(state, DT, [{ type: 'arenaCarriers', every: 3 }]);
    place(state, ['crawler', 'crawler', 'crawler']);
    play(state, DT, [{ type: 'arenaCarriers', every: 3 }]);
    expect(standing(state).map((e) => isCarrier(e))).toEqual([false, false, false, false, true]);
    play(state, DT, [{ type: 'arenaCarriers', every: 0 }]);
    expect(standing(state).map((e) => isCarrier(e))).toEqual([false, false, false, false, true]);
  });

  it('make every standing machine a carrier once the carriers are set to All, or while machines can\'t die', () => {
    for (const command of [{ type: 'arenaCarriers', every: 1 }, switched('machinesDeathless', true)] satisfies Command[]) {
      const state = arenaWith([]);
      place(state, ['crawler', 'crawler', 'crawler']);
      play(state, DT, [{ type: 'arenaCarriers', every: 0 }]);
      expect(standing(state).some((e) => isCarrier(e))).toBe(false);
      play(state, DT, [command]);
      expect(standing(state).map((e) => isCarrier(e))).toEqual([true, true, true]);
    }
  });

  it('break the machine nearest U-7 to just under broken, so the next press Links it', () => {
    const state = untouchable(arenaWith(['loader']));
    const [loader] = standing(state);
    place(state, ['loader']);
    play(state, DT, [switched('machinesFight', false)]);
    const far = standing(state).find((e) => e !== loader)!;
    far.x = far.prevX = state.hero.x - 8;
    play(state, DT, [{ type: 'breakNearest' }]);
    expect([isBroken(state, loader!), isBroken(state, far)]).toEqual([true, false]);
    expect(loader!.hp).toBeGreaterThan(loader!.maxHp * 0.2);
    const linked = play(state, 3, [{ type: 'attackNearest' }]);
    expect(linked.some((e) => e.type === 'Signal' && e.name === LINK_SIGNALS.finished)).toBe(true);
    expect(loader!.dead).toBe(true);
  });

  it('bring every crowd back as it started, the machines fallen, strayed or placed among them gone, and let go of the one U-7 was going for', () => {
    const state = untouchable(createGameState(content, 1));
    const ls = currentLevel(state);
    const start = ls.enemies.map((e) => [e.kind, e.x, e.y]);
    const [first, second] = ls.enemies;
    first!.dead = true;
    second!.x += 4;
    place(state, ['loader']);
    state.hero.targetId = second!.id;
    play(state, DT, [{ type: 'resetCrowds' }]);
    expect(ls.enemies.map((e) => [e.kind, e.x, e.y])).toEqual(start);
    expect(ls.enemies.every((e) => !e.dead && e.hp === e.maxHp && ls.crowds.some((c) => c.members.includes(e.id)))).toBe(true);
    expect(state.hero.targetId).toBeNull();
  });

  it('break nearest leaves a machine already below broken as it is, rather than healing it', () => {
    const state = untouchable(arenaWith(['loader']));
    const [loader] = standing(state);
    loader!.hp = 3;
    play(state, DT, [switched('machinesFight', false), { type: 'breakNearest' }]);
    expect(loader!.hp).toBe(3);
  });

  it('clear the machines\' shots out of the air as the crowds come back', () => {
    const state = untouchable(arenaWith(['sentry']));
    for (let t = 0; t < 8 && state.projectiles.length === 0; t += DT) play(state, DT);
    expect(state.projectiles.length).toBeGreaterThan(0);
    play(state, DT, [{ type: 'resetCrowds' }]);
    expect(state.projectiles).toEqual([]);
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
