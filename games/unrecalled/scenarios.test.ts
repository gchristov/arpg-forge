import { describe, expect, it } from 'vitest';
import { damageEnemy, gainXp } from './rules/combat';
import { questGoal } from './rules/quest-goal';
import { createGameState } from './rules/setup';
import { makeEnemy } from './rules/spawning';
import { isBlocked } from '../../engine/world/collision';
import { currentLevel, type Command, type GameState, type SimEvent } from './rules/state';
import { unrecalledContent } from './content/world';
import { jumpToStep } from './rules/shortcuts';
import { stepIndex } from './rules/story-steps';
import { ARENA_WAVES, armForPractice, readyForPractice } from './levels/arena';
import { BLOW_SIGNALS, isBlow, type BlastSettings } from './extensions/blaster';
import { SWING_SIGNALS } from './extensions/basic-attack';
import { isBroken, LINK_SIGNALS } from './extensions/link';
import { isCarrier } from './extensions/carriers';
import { LAB } from './levels/lab';
import { FLOOR_ORDER } from './levels/foundry';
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

const PACK = ['crawler', 'crawler', 'crawler', 'crawler', 'loader', 'loader'];

/** The practice arena with no waves, and these machines standing together a few tiles from U-7, for trying one fight out. */
function arenaWith(kinds: string[]): GameState {
  const state = createGameState(content, 1, 'arena');
  const ls = currentLevel(state);
  // Waves only come once these are down.
  const { x, y } = state.hero;
  kinds.forEach((kind, i) => ls.enemies.push(makeEnemy(state, kind, x + 4 + (i % 3) * 0.7, y + Math.floor(i / 3) * 0.8, ls.enemyStrength)));
  return state;
}

/** A hero nothing can stop, so a test can walk the Foundry without fighting its way through. */
function untouchable(state: GameState): GameState {
  state.hero.hp = state.hero.maxHp = 1e9;
  return state;
}

/** Walks onto the current level's portal to `to`, and returns every event on the way. */
function takeDoor(state: GameState, to: string): SimEvent[] {
  const door = currentLevel(state).level.portals.find((p) => p.to === to)!;
  return [...play(state, 25, [{ type: 'walkInto', tx: door.tx, ty: door.ty }]), ...play(state, 1)];
}

/** Talks to someone in the current level by kind, walking up to them first. */
function talkTo(state: GameState, kind: string): SimEvent[] {
  const npc = currentLevel(state).npcs.find((n) => n.kind === kind)!;
  return play(state, 15, [{ type: 'talk', npcId: npc.id }]);
}

/** Chooses a reply in a conversation with someone in the current level, by their kind. */
function answer(state: GameState, kind: string, id: string): SimEvent[] {
  const npc = currentLevel(state).npcs.find((n) => n.kind === kind)!;
  return play(state, 1, [{ type: 'reply', npcId: npc.id, id }]);
}

/** Uses the current level's readable `id`, walking up to it first. */
function use(state: GameState, id: string): SimEvent[] {
  const index = currentLevel(state).readables.findIndex((r) => r.id === id);
  return play(state, 30, [{ type: 'read', index }]);
}

/** Walks over to a weapon lying on the current level's ground, which picks it up. */
function pickUp(state: GameState, weapon: string): SimEvent[] {
  const item = currentLevel(state).items.find((i) => i.weapon === weapon)!;
  return play(state, 15, [{ type: 'walk', x: item.x, y: item.y }]);
}

/** U-7 with nothing able to stop it and every machine falling to it at once, for following the story without the fights. */
function unstoppable(state: GameState): GameState {
  untouchable(state).hero.damage = [1000, 1000];
  return state;
}

/** The way back up from the deepest floor to Rustbelt, through every floor and the depot. */
const WAY_BACK = [...[...FLOOR_ORDER].reverse().slice(1), 'tradingPost', 'rustbelt'];

/**
 * A new game with the story at its end, so every door it keeps locked is open, already through Mags's depot and its
 * back door into Intake.
 */
function inIntake(): GameState {
  const state = untouchable(createGameState(content, 1));
  jumpToStep(state, content.quest.length - 1);
  const depot = currentLevel(state).level.structures.findIndex((s) => s.kind === 'tradingPost');
  play(state, 25, [{ type: 'enterStructure', index: depot }]);
  play(state, 1);
  takeDoor(state, 'intake');
  return state;
}

// These cover how the game's places and mechanics fit together, not its story, which is still changing: the story's
// names and links are checked by the story checks in content.test.ts, and the one playthrough below only asks that
// following the guide reaches the end.
describe('Unrecalled scenarios', () => {
  it('can be played to the end by following where the guide points', () => {
    const state = unstoppable(createGameState(content, 1));
    for (let goal = questGoal(state), moves = 0; goal && moves < 100; goal = questGoal(state), moves++) {
      const at = (t: { tx: number; ty: number }) => t.tx + 0.5 === goal!.x && t.ty + 0.5 === goal!.y;
      const ls = currentLevel(state);
      const enemy = ls.enemies.find((e) => e.id === goal!.actorId);
      const npc = ls.npcs.find((n) => n.id === goal!.actorId);
      const readable = ls.readables.find(at);
      const dropped = ls.items.find((i) => i.x === goal!.x && i.y === goal!.y);
      if (enemy) {
        for (let i = 0; i < 60 && !enemy.dead; i++) play(state, 1, [{ type: 'attack', enemyId: enemy.id }]);
      } else if (npc) {
        talkTo(state, npc.kind);
        const waitsFor = state.rules.quest[state.quest + 1]?.reachedBy;
        if (waitsFor?.type === 'reply') answer(state, npc.kind, waitsFor.id);
      } else if (dropped?.weapon) {
        pickUp(state, dropped.weapon);
      } else if (readable) {
        use(state, readable.id);
      } else {
        const door = ls.level.portals.find(at)!;
        takeDoor(state, door.to);
      }
    }
    expect(state.quest).toBe(content.quest.length - 1);
  });

  it('walks into each of Rustbelt\'s buildings and back out of the same door', () => {
    const state = untouchable(createGameState(content, 1));
    for (const [index, building] of currentLevel(state).level.structures.entries()) {
      play(state, 25, [{ type: 'enterStructure', index }]);
      play(state, 1);
      expect(state.levelId).not.toBe('rustbelt');
      takeDoor(state, 'rustbelt');
      expect(state.levelId).toBe('rustbelt');
      expect(Math.floor(state.hero.y)).toBe(building.door.ty + 1);
    }
  });

  it('climbs the depot\'s stairs to its office and comes back down to the stairs', () => {
    const state = untouchable(createGameState(content, 1));
    const depot = currentLevel(state).level.structures.findIndex((s) => s.kind === 'tradingPost');
    play(state, 25, [{ type: 'enterStructure', index: depot }]);
    play(state, 1);
    takeDoor(state, 'depotOffice');
    expect(state.levelId).toBe('depotOffice');
    takeDoor(state, 'tradingPost');
    const stairs = currentLevel(state).level.portals.find((p) => p.to === 'depotOffice')!;
    expect(Math.hypot(state.hero.x - (stairs.tx + 0.5), state.hero.y - (stairs.ty + 0.5))).toBeLessThan(1.5);
  });

  it('goes down through every floor of the Foundry, and back up through the depot to Rustbelt', () => {
    const state = inIntake();
    for (const next of FLOOR_ORDER.slice(1)) {
      takeDoor(state, next);
      expect(state.levelId).toBe(next);
    }
    for (const previous of WAY_BACK) {
      takeDoor(state, previous);
      expect(state.levelId).toBe(previous);
    }
  });

  it('gets U-7 back up at the entrance of the floor it fell on', () => {
    const state = inIntake();
    takeDoor(state, FLOOR_ORDER[1]!);
    state.hero.hp = 0;
    state.hero.dead = true;
    play(state, 0.1, [{ type: 'respawn' }]);
    expect(state.levelId).toBe(FLOOR_ORDER[1]);
    expect(state.hero.dead).toBe(false);
  });

  it('sets off the EMP among a pack of crawlers, hitting them all and turning them on U-7', () => {
    const state = untouchable(arenaWith(PACK));
    const emp = content.hero.skills[0]!;
    jumpToStep(state, emp.fromStep ? stepIndex(content.quest, emp.fromStep) : 0);
    const pack = currentLevel(state).enemies.filter((e) => e.kind === 'crawler').slice(0, 3);
    const middle = { x: pack.reduce((s, e) => s + e.x, 0) / 3, y: pack.reduce((s, e) => s + e.y, 0) / 3 };
    state.hero.x = state.hero.prevX = middle.x;
    state.hero.y = state.hero.prevY = middle.y + 0.6;
    const events = play(state, 1 / 60, [{ type: 'useSkill', slot: 0 }]);
    const hit = new Set(events.flatMap((e) => (e.type === 'EnemyDamaged' ? [e.enemyId] : [])));
    expect(pack.filter((e) => hit.has(e.id)).length).toBeGreaterThanOrEqual(2);
    play(state, 0.5);
    expect(pack.filter((e) => hit.has(e.id)).every((e) => e.mode === 'chase')).toBe(true);
  });

  it('sends the practice arena\'s machines at U-7 in waves, straight on, without looking it over', () => {
    const state = createGameState(content, 1, 'arena');
    const events = play(state, ARENA_WAVES.rest + 6);
    expect(events.some((e) => e.type === 'Signal' && e.name === WAVE_SIGNAL)).toBe(true);
    expect(events.some((e) => e.type === 'Signal' && e.name === 'recognised')).toBe(false);
    expect(events.some((e) => e.type === 'HeroHurt')).toBe(true);
  });

  it('sends the arena\'s waves after a rest, the next only once the last is down, each bigger and tougher', () => {
    const state = untouchable(createGameState(content, 1, 'arena'));
    const waveIn = (seconds: number) => play(state, seconds).filter((e) => e.type === 'Signal' && e.name === WAVE_SIGNAL).length;
    expect(waveIn(ARENA_WAVES.rest - 0.1)).toBe(0);
    expect(waveIn(0.2)).toBe(1);
    const first = currentLevel(state).enemies.filter((e) => !e.dead);
    expect(first.every((e) => e.hunting)).toBe(true);
    expect(waveIn(5)).toBe(0);
    for (const e of first) e.dead = true;
    expect(waveIn(ARENA_WAVES.rest + 0.1)).toBe(1);
    const second = currentLevel(state).enemies.filter((e) => !e.dead);
    expect(waveOn(state, state.levelId)).toBe(2);
    expect(Math.min(...second.map((e) => e.strength))).toBeGreaterThan(Math.max(...first.map((e) => e.strength)));
  });

  it('rests between the arena\'s waves, patching U-7 up by its share of full health and counting down', () => {
    const state = createGameState(content, 1, 'arena');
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
    const state = createGameState(content, 1, 'arena');
    const { hero } = state;
    hero.hp = hero.maxHp * 0.2;
    hero.lastHurtAt = state.time;
    play(state, ARENA_WAVES.rest - 0.2);
    expect(waveOn(state, state.levelId)).toBe(0);
    const regen = state.rules.hero.healthRegen * Math.max(0, ARENA_WAVES.rest - state.rules.hero.healthRegenDelay);
    expect(hero.hp - hero.maxHp * 0.2).toBeLessThanOrEqual(regen + 1e-9);
  });

  it('sends no more than two loaders in any of the arena\'s waves', () => {
    const state = untouchable(createGameState(content, 3, 'arena'));
    const level = currentLevel(state);
    for (let wave = 0; wave < 10; wave++) {
      play(state, ARENA_WAVES.rest + 0.1);
      const alive = level.enemies.filter((m) => !m.dead);
      expect(alive.filter((m) => m.kind === 'loader').length).toBeLessThanOrEqual(2);
      for (const e of alive) e.dead = true;
    }
  });

  it('gathers each wave\'s machines clear of the arena\'s walls, so none starts stuck in one', () => {
    const state = untouchable(createGameState(content, 3, 'arena'));
    const level = currentLevel(state);
    for (let wave = 0; wave < 6; wave++) {
      play(state, ARENA_WAVES.rest + 0.1);
      for (const e of level.enemies.filter((m) => !m.dead)) {
        expect(isBlocked(level.level.map, e.x, e.y, e.r + 0.4)).toBe(false);
        e.dead = true;
      }
    }
  });

  it('starts U-7 in the practice arena with its fists and the EMP, or the weapon asked for', () => {
    const state = untouchable(arenaWith(PACK));
    readyForPractice(state, null);
    expect([state.hero.weapon, state.hero.weapons]).toEqual([null, []]);
    for (const e of currentLevel(state).enemies) e.dead = true;
    const events = play(state, 1 / 60, [{ type: 'useSkill', slot: 0 }, { type: 'attackNearest' }]);
    expect(events.some((e) => e.type === 'SkillUsed' && e.skill === 'emp')).toBe(true);
    expect(events.some((e) => e.type === 'Signal' && e.name === SWING_SIGNALS.swung)).toBe(true);
    readyForPractice(state, 'chainsaw');
    expect([state.hero.weapon, state.hero.weapons]).toEqual(['chainsaw', ['chainsaw']]);
  });

  it('swings at a machine again and again with attack held, and with a weapon in hand fights with it instead', () => {
    const state = untouchable(arenaWith([]));
    readyForPractice(state, null);
    const ls = currentLevel(state);
    const machine = makeEnemy(state, 'loader', state.hero.x + 1.4, state.hero.y, ls.enemyStrength);
    machine.hp = machine.maxHp = 1e6;
    ls.enemies.push(machine);
    state.hero.facingX = 1;
    state.hero.facingY = 0;
    const events: SimEvent[] = [];
    for (let i = 0; i < 120; i++) events.push(...unrecalledStep(state, { commands: [{ type: 'attackNearest' }], held: null }, DT));
    expect(events.filter((e) => e.type === 'Signal' && e.name === SWING_SIGNALS.swung).length).toBeGreaterThanOrEqual(4);
    expect(machine.hp).toBeLessThan(machine.maxHp);
    armForPractice(state, 'blaster');
    play(state, 1);
    const armed = play(state, 1, [{ type: 'attack', enemyId: machine.id }]);
    expect(armed.some((e) => e.type === 'Signal' && e.name === SWING_SIGNALS.swung)).toBe(false);
    expect(armed.some((e) => e.type === 'EnemyDamaged' && e.enemyId === machine.id)).toBe(true);
  });

  it("takes the chainsaw from the arena's cache, swaps to the blaster and back, and tears into a machine the EMP knocked down", () => {
    const state = untouchable(arenaWith([]));
    readyForPractice(state, 'blaster');
    expect(state.hero.weapons).toEqual(['blaster']);
    const cache = currentLevel(state).containers.findIndex((c) => c.weapon === 'chainsaw');
    // It drops beside the cache, maybe close enough to be picked up at once; if not, U-7 walks over to it.
    const picked = play(state, 6, [{ type: 'open', index: cache }]);
    const saw = currentLevel(state).items.find((i) => i.weapon === 'chainsaw');
    if (saw) picked.push(...play(state, 3, [{ type: 'walk', x: saw.x, y: saw.y }]));
    expect(picked.some((e) => e.type === 'PickedUp' && e.weapon === 'chainsaw')).toBe(true);
    expect([state.hero.weapon, state.hero.weapons]).toEqual(['chainsaw', ['blaster', 'chainsaw']]);
    play(state, 0.1, [{ type: 'swapWeapon' }]);
    expect(state.hero.weapon).toBe('blaster');
    play(state, 0.1, [{ type: 'swapWeapon' }]);
    expect(state.hero.weapon).toBe('chainsaw');

    const ls = currentLevel(state);
    const { x, y } = state.hero;
    const machine = makeEnemy(state, 'loader', x + 1.2, y, ls.enemyStrength);
    machine.hp = machine.maxHp = 1e6;
    ls.enemies.push(machine);
    state.hero.resource = 0;
    play(state, 2, [{ type: 'attack', enemyId: machine.id }]);
    // More than the trickle of charge alone would bring back.
    expect(state.hero.resource).toBeGreaterThan(state.rules.hero.resourceRegen * 2 + 2);
    state.hero.resource = state.hero.maxResource;
    const before = machine.hp;
    play(state, 1, [{ type: 'useSkill', slot: 0 }]);
    expect(machine.stunnedFor).toBeGreaterThan(0);
    expect(state.hero.targetId).toBe(machine.id);
    expect(machine.hp).toBeLessThan(before);
  });

  it('holds the blaster\'s beam on a machine from out of reach, and closes in to strike one the EMP knocked down', () => {
    const state = untouchable(arenaWith(PACK));
    readyForPractice(state, 'blaster');
    const machine = currentLevel(state).enemies[0]!;
    machine.hp = machine.maxHp = 1e6;
    const beam = play(state, 3, [{ type: 'attack', enemyId: machine.id }]);
    expect(beam.some((e) => e.type === 'EnemyDamaged' && e.enemyId === machine.id)).toBe(true);
    expect(beam.some((e) => e.type === 'Signal' && isBlow(e.name))).toBe(false);
    machine.stunnedFor = 3;
    const strikes = play(state, 2.5);
    expect(strikes.some((e) => e.type === 'Signal' && isBlow(e.name))).toBe(true);
  });

  it('fires a bolt straight ahead with the blaster when no machine is near', () => {
    const state = untouchable(arenaWith(PACK));
    readyForPractice(state, 'blaster');
    for (const e of currentLevel(state).enemies) e.dead = true;
    const shots = play(state, 0.1, [{ type: 'attackNearest' }]);
    expect(shots.some((e) => e.type === 'SkillUsed' && e.skill === 'bolt')).toBe(true);
    expect(state.projectiles).toHaveLength(1);
  });

  it('after the EMP, goes for a machine it knocked down and moves on to the next once it falls', () => {
    const state = untouchable(arenaWith(PACK));
    readyForPractice(state, 'blaster');
    const [first, second, ...others] = currentLevel(state).enemies;
    for (const other of others) other.dead = true;
    state.hero.x = first!.x - 1.5;
    state.hero.y = first!.y;
    second!.x = first!.x + 0.5;
    second!.y = first!.y + 0.8;
    // Tough enough to outlast the EMP itself, but not two or three strikes.
    first!.hp = 30;
    second!.hp = second!.maxHp = 1e6;
    const emp = state.rules.hero.skills.findIndex((s) => s.id === 'emp');
    play(state, 1 / 60, [{ type: 'useSkill', slot: emp }]);
    expect([first!.id, second!.id]).toContain(state.hero.targetId);
    const events = play(state, 1.5);
    expect(events.some((e) => e.type === 'EnemyKilled' && e.enemyId === first!.id)).toBe(true);
    expect(events.some((e) => e.type === 'Signal' && isBlow(e.name) && e.enemyId === second!.id)).toBe(true);
  });

  it('strikes a machine that\'s down with a combo of blows in turn, starting afresh on the next machine', () => {
    const state = untouchable(arenaWith(PACK));
    readyForPractice(state, 'blaster');
    const [machine, ...others] = currentLevel(state).enemies;
    for (const other of others) other.dead = true;
    state.hero.x = machine!.x - 0.8;
    state.hero.y = machine!.y;
    machine!.hp = machine!.maxHp = 1e6;
    machine!.stunnedFor = 10;
    state.hero.targetId = machine!.id;
    const blows = play(state, 3).flatMap((e) => (e.type === 'Signal' && isBlow(e.name) ? [e.name] : []));
    expect(blows.slice(0, 6)).toEqual([...BLOW_SIGNALS, ...BLOW_SIGNALS]);
  });

  it('siphons charge with the beam, and none with strikes', () => {
    const state = untouchable(arenaWith(PACK));
    readyForPractice(state, 'blaster');
    const [machine, ...others] = currentLevel(state).enemies;
    for (const other of others) other.dead = true;
    state.hero.x = machine!.x - 3;
    state.hero.y = machine!.y;
    machine!.hp = machine!.maxHp = 1e6;
    state.hero.resource = 0;
    state.hero.targetId = machine!.id;
    const { blast } = state.rules.hero.weapons!.blaster!.attack as { blast: BlastSettings };
    play(state, 1);
    expect(state.hero.resource).toBeGreaterThanOrEqual(blast.charge * 0.8);
    machine!.stunnedFor = 3;
    machine!.hp = 1;
    const before = state.hero.resource;
    play(state, 0.6);
    expect(machine!.dead).toBe(true);
    expect(state.hero.resource - before).toBeLessThanOrEqual(state.rules.hero.resourceRegen * 0.6 + 0.01);
  });

  it('makes the machines tougher on every floor down, and keeps pace as U-7 levels up', () => {
    const state = createGameState(content, 1);
    const strengths = FLOOR_ORDER.map((id) => state.levels[id]!.enemyStrength);
    expect(strengths).toEqual([...strengths].sort((a, b) => a - b));
    expect(new Set(strengths).size).toBe(strengths.length);

    const loader = state.levels.intake!.enemies.find((e) => e.kind === 'loader')!;
    const before = loader.maxHp;
    gainXp(state, state.hero.xpNext, []);
    expect(state.hero.level).toBe(2);
    // Five percent stronger, give or take rounding.
    expect(Math.abs(loader.maxHp - before * 1.05)).toBeLessThanOrEqual(1);
  });

  it('keeps the feel lab\'s machine and U-7 standing whatever they take, the machine fighting back all along', () => {
    const state = createGameState(content, 1, LAB);
    armForPractice(state, null);
    const [machine] = currentLevel(state).enemies;
    const events = play(state, 60);
    expect(events.filter((e) => e.type === 'HeroHurt').length).toBeGreaterThan(5);
    expect([state.hero.dead, state.hero.hp >= 1]).toEqual([false, true]);
    for (let i = 0; i < 20; i++) damageEnemy(state, machine!, machine!.maxHp / 3, false, 0, 0, 0, []);
    expect(machine!.dead).toBe(false);
    expect(machine!.hp).toBeGreaterThan(machine!.maxHp * 0.1);
  });

  it('lets the attack button Link the feel lab\'s machine, which always carries a part and gets straight back up, and gives U-7 its fists and no EMP there', () => {
    const state = untouchable(createGameState(content, 1, LAB));
    armForPractice(state, null);
    expect(state.hero.weapon).toBe(null);
    play(state, DT);
    const [machine] = currentLevel(state).enemies;
    expect(isCarrier(machine!)).toBe(true);
    machine!.hp = machine!.maxHp * 0.2;
    const linked = play(state, 3, [{ type: 'attackNearest' }]);
    expect(linked.some((e) => e.type === 'Signal' && e.name === LINK_SIGNALS.finished)).toBe(true);
    expect([machine!.dead, machine!.hp, isCarrier(machine!)]).toEqual([false, machine!.maxHp, true]);
    const burst = play(state, 1, [{ type: 'useSkill', slot: 0 }]);
    expect(burst.some((e) => e.type === 'SkillUsed')).toBe(false);
    expect(state.hero.resource).toBe(state.hero.maxResource);
  });

  it('holds the feel lab\'s machine calm: it stands facing U-7 and doesn\'t fight, even when hit, until it\'s let go', () => {
    const state = createGameState(content, 1, LAB);
    armForPractice(state, null);
    const [machine] = currentLevel(state).enemies;
    const { x, y } = machine!;
    const calm = play(state, 10, [{ type: 'calmLab', on: true }]);
    damageEnemy(state, machine!, 5, false, 0, 0, 0, []);
    calm.push(...play(state, 10));
    expect(calm.filter((e) => e.type === 'HeroHurt' || (e.type === 'Swung' && e.actorId === machine!.id))).toEqual([]);
    expect([machine!.x, machine!.y]).toEqual([x, y]);
    const { hero } = state;
    const d = Math.hypot(hero.x - x, hero.y - y);
    expect(machine!.facingX * (hero.x - x) / d + machine!.facingY * (hero.y - y) / d).toBeGreaterThan(0.99);

    const fighting = play(state, 10, [{ type: 'calmLab', on: false }]);
    expect(fighting.filter((e) => e.type === 'HeroHurt').length).toBeGreaterThan(0);
  });

  it('breaks the feel lab\'s machine on the panel\'s command, so the next press Links it', () => {
    const state = createGameState(content, 1, LAB);
    armForPractice(state, null);
    const [machine] = currentLevel(state).enemies;
    play(state, DT, [{ type: 'calmLab', on: true }, { type: 'breakLabMachine' }]);
    expect(isBroken(state, machine!)).toBe(true);
    expect(machine!.hp).toBeGreaterThan(machine!.maxHp * 0.2);
    const linked = play(state, 3, [{ type: 'attackNearest' }]);
    expect(linked.some((e) => e.type === 'Signal' && e.name === LINK_SIGNALS.finished)).toBe(true);
    expect([machine!.dead, machine!.hp]).toEqual([false, machine!.maxHp]);
  });
});
