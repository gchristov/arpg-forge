import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { isBlocked } from '../../../engine/world/collision';
import { unrecalledContent } from '../content/world';
import { damageEnemy } from '../rules/combat';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { blowsLanded } from '../rules/moves/attacks';
import { windingUp } from '../rules/moves/strike';
import { unrecalledStep } from '../step';
import { canLinkOnto, freeAllySlot, linkableWreck } from './allies';
import { isCarrier } from './carriers';
import { floorParts } from './parts';
import { isWreck, wreckSettings } from './wrecks';
import { LEAP_CLIPS, type LeapSettings } from './leap';

const DT = 1 / 60;
const TRACKER = unrecalledContent().enemies.tracker!;
const SLASH = TRACKER.attacks!.slash!;
const THRUST = TRACKER.attacks!.thrust!;
/** Seconds into a cut's wind-up it holds its aim from. */
const LOCKS_AT = SLASH.track! * TRACKER.windUp;

/** Plays Unrecalled's rules for a while, sending `commands` on the first step, calling `each` after every step. */
function play(state: GameState, seconds: number, commands: Command[] = [], each?: (events: SimEvent[]) => void): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const events = unrecalledStep(state, { commands: i === 0 ? commands : [], held: null }, DT);
    each?.(events);
    all.push(...events);
  }
  return all;
}

/** The practice arena with no crowds, U-7 at its start facing east, unhurt by anything unless `hurtable`. */
function emptyArena(hurtable = false): GameState {
  const state = createGameState(unrecalledContent(), 1);
  const ls = currentLevel(state);
  ls.enemies.length = 0;
  ls.crowds.length = 0;
  Object.assign(state.hero, { facingX: 1, facingY: 0 });
  if (!hurtable) state.hero.hp = state.hero.maxHp = 1e9;
  return state;
}

/** A machine of `kind` `ahead` tiles east of U-7, coming for it, ready to strike. */
function placed(state: GameState, kind: string, ahead: number, dy = 0): Enemy {
  const ls = currentLevel(state);
  const machine = makeEnemy(state, kind, state.hero.x + ahead, state.hero.y + dy, ls.enemyStrength);
  Object.assign(machine, { mode: 'chase', attackCooldown: 0, facingX: -1, facingY: 0 });
  ls.enemies.push(machine);
  return machine;
}

/** When the tracker `id` starts each wind-up and each blow lands, in game seconds. */
function blowTimes(state: GameState, tracker: Enemy, seconds: number): { windUps: number[]; blows: number[] } {
  const windUps: number[] = [];
  const blows: number[] = [];
  let winding = false;
  play(state, seconds, [], (events) => {
    if (windingUp(tracker) && !winding) windUps.push(state.time);
    winding = windingUp(tracker);
    if (events.some((e) => e.type === 'Swung' && e.actorId === tracker.id)) blows.push(state.time);
  });
  return { windUps, blows };
}

const hurt = (events: SimEvent[]) => events.filter((e) => e.type === 'HeroHurt');

describe('the tracker', () => {
  it('is more than two loaders tough, and grows with U-7 as every machine does', () => {
    const { enemies } = unrecalledContent();
    expect(TRACKER.hp / enemies.loader!.hp).toBeGreaterThanOrEqual(2);
    expect(TRACKER.hp / enemies.crawler!.hp).toBeGreaterThanOrEqual(8);
    const state = emptyArena();
    const before = placed(state, 'tracker', 3).maxHp;
    play(state, DT, [{ type: 'shiftHeroLevel', by: 2 }]);
    expect(currentLevel(state).enemies[0]!.maxHp).toBeGreaterThan(before);
  });

  it('stands its ground under blows, where a loader is knocked back', () => {
    for (const [kind, moves] of [['tracker', false], ['loader', true]] as const) {
      const state = emptyArena();
      play(state, DT, [{ type: 'arenaSwitch', name: 'machinesFight', on: false }]);
      const machine = placed(state, kind, 1.2);
      const x = machine.x;
      damageEnemy(state, machine, 1, false, 1, 0, 0.7, []);
      play(state, 0.5);
      expect(machine.x - x > 0.3, kind).toBe(moves);
    }
  });

  it('slashes through blows landing as it winds up', () => {
    const state = emptyArena(true);
    const tracker = placed(state, 'tracker', 1.2);
    let swung = false;
    play(state, TRACKER.windUp + 0.1, [], (events) => {
      if (windingUp(tracker)) damageEnemy(state, tracker, 1, false, 1, 0, 0.7, []);
      swung ||= events.some((e) => e.type === 'Swung' && e.actorId === tracker.id);
    });
    expect(swung).toBe(true);
    expect(state.hero.hp).toBeLessThan(state.hero.maxHp);
  });

  it('winds up slowly, a heavy machine, for well over half a second before each cut', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 1.2);
    const { windUps, blows } = blowTimes(state, tracker, 5);
    expect(blows.length).toBeGreaterThanOrEqual(3);
    blows.forEach((blow, i) => expect(blow - windUps[i]!).toBeCloseTo(TRACKER.windUp, 1));
    expect(TRACKER.windUp).toBeGreaterThanOrEqual(0.6);
    expect(TRACKER.windUp).toBeLessThanOrEqual(0.8);
  });

  it('cuts twice, then pauses a little over a second before the next run', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 1.2);
    const { blows } = blowTimes(state, tracker, 7);
    const gaps = blows.slice(1).map((t, i) => t - blows[i]!);
    const withinRun = TRACKER.windUp + TRACKER.combo!.gapSeconds;
    expect(gaps[0]).toBeCloseTo(withinRun, 1);
    expect(gaps[1]).toBeGreaterThan(TRACKER.windUp + TRACKER.cooldown * 0.8);
    expect(TRACKER.cooldown).toBeLessThanOrEqual(1.3);
    expect(gaps[2]).toBeCloseTo(withinRun, 1);
  });

  it('ends its run early with its pause once U-7 is out of reach as the next cut is due', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 1.2);
    const first = blowTimes(state, tracker, TRACKER.windUp + 0.1).blows[0]!;
    Object.assign(state.hero, { x: state.hero.x - 2.5, prevX: state.hero.x - 2.5 });
    const { windUps } = blowTimes(state, tracker, 3);
    expect(windUps[0]! - first).toBeGreaterThan(TRACKER.cooldown * 0.8);
  });

  it('hurts U-7 with a slash in reach, harder than a crawler bites', () => {
    const state = emptyArena(true);
    const tracker = placed(state, 'tracker', 1.2);
    const { blows } = blowTimes(state, tracker, 1);
    expect(blows).toHaveLength(1);
    const lost = state.hero.maxHp - state.hero.hp;
    expect(lost).toBeGreaterThan(unrecalledContent().enemies.crawler!.damage[1]);
  });

  it('misses U-7 stepping out of reach while it winds up', () => {
    const state = emptyArena(true);
    const tracker = placed(state, 'tracker', 1.2);
    play(state, DT);
    expect(windingUp(tracker)).toBe(true);
    const { hero } = state;
    const events = play(state, TRACKER.windUp + 0.1, [{ type: 'walk', x: hero.x - 4, y: hero.y }]);
    expect(events.some((e) => e.type === 'Swung' && e.actorId === tracker.id)).toBe(true);
    expect(hurt(events)).toEqual([]);
  });

  it('lands its second cut, the run\'s last, harder than its first', () => {
    const state = emptyArena(true);
    const tracker = placed(state, 'tracker', 1.2);
    const cuts = hurt(play(state, TRACKER.windUp * 2 + TRACKER.combo!.gapSeconds + 0.2)).map((e) => e.type === 'HeroHurt' ? e.amount : 0);
    expect(cuts).toHaveLength(2);
    expect(cuts[1]!).toBeGreaterThanOrEqual(Math.round(TRACKER.damage[0] * TRACKER.combo!.finisher!));
    expect(cuts[0]!).toBeLessThanOrEqual(TRACKER.damage[1]);
    expect(TRACKER.combo!.finisher!).toBeGreaterThan(1.5);
  });

  it('stands through each cut\'s follow-through, not walking after U-7 or winding up again, before its next move', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 1.2);
    let landed = -1;
    play(state, TRACKER.windUp + 0.2, [], (events) => {
      if (landed < 0 && events.some((e) => e.type === 'Swung' && e.actorId === tracker.id)) landed = state.time;
    });
    expect(landed).toBeGreaterThan(0);
    const { hero } = state;
    // Out of reach of its next cut, the thrust, and too near to leap.
    hero.x = hero.prevX = tracker.x - (THRUST.reach + 0.15);
    const from = { x: tracker.x, y: tracker.y };
    play(state, TRACKER.followThrough! - (state.time - landed) - 0.05);
    expect([tracker.x, tracker.y]).toEqual([from.x, from.y]);
    expect(windingUp(tracker)).toBe(false);
    play(state, 0.5);
    expect(tracker.x).not.toBe(from.x);
  });

  it('counts its blows through a run, so each can look its own, and starts again with the next run', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 1.2);
    const places: number[] = [];
    let winding = false;
    for (let i = 0; i < Math.round(6 / DT); i++) {
      play(state, DT);
      if (windingUp(tracker) && !winding) places.push(blowsLanded(tracker));
      winding = windingUp(tracker);
    }
    expect(places.slice(0, 4)).toEqual([0, 1, 0, 1]);
  });

  it('comes round slowly, a heavy machine, turning no faster than its turn speed', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 3);
    Object.assign(tracker, { facingX: 1, facingY: 0 });
    play(state, 0.25);
    const turned = Math.acos(Math.max(-1, Math.min(1, tracker.facingX / Math.hypot(tracker.facingX, tracker.facingY))));
    expect(turned).toBeLessThanOrEqual(TRACKER.turnSpeed! * 0.25 + 1e-6);
    expect(turned).toBeGreaterThan(0);
  });

  it('comes round to face U-7 before it winds up, rather than cutting at the air behind it', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 1.2);
    Object.assign(tracker, { facingX: 1, facingY: 0 });
    play(state, DT);
    expect(windingUp(tracker)).toBe(false);
    let first = -1;
    play(state, 3, [], () => {
      if (first < 0 && windingUp(tracker)) first = state.time;
    });
    expect(first).toBeGreaterThan(0);
    const facing = Math.hypot(tracker.facingX, tracker.facingY);
    const towards = (state.hero.x - tracker.x) / Math.hypot(state.hero.x - tracker.x, state.hero.y - tracker.y);
    expect(tracker.facingX / facing).toBeCloseTo(towards, 0);
  });

  it('holds the aim it has locked, missing U-7 stepping round to its side within reach late in the wind-up', () => {
    const state = emptyArena(true);
    const tracker = placed(state, 'tracker', 1.2);
    play(state, LOCKS_AT + 0.05);
    expect(windingUp(tracker)).toBe(true);
    const { hero } = state;
    hero.x = hero.prevX = tracker.x;
    hero.y = hero.prevY = tracker.y + 1.1;
    const events = play(state, TRACKER.windUp + 0.05);
    expect(events.some((e) => e.type === 'Swung' && e.actorId === tracker.id)).toBe(true);
    expect(hurt(events)).toEqual([]);
  });

  it('sweeps an arc, cutting U-7 and its ally beside it at once', () => {
    const state = emptyArena(true);
    const tracker = placed(state, 'tracker', 1.2);
    const ally = makeEnemy(state, 'crawler', state.hero.x + 0.4, state.hero.y + 0.4, 1);
    Object.assign(ally, { ally: true, mode: 'chase', stunnedFor: 10 });
    currentLevel(state).allies.push(ally);
    const events = play(state, TRACKER.windUp + 0.1);
    expect(events.some((e) => e.type === 'Swung' && e.actorId === tracker.id)).toBe(true);
    expect(hurt(events)).toHaveLength(1);
    expect(ally.hp).toBeLessThan(ally.maxHp);
  });

  it('misses U-7 well off to its side, its cut only as wide as it looks', () => {
    const state = emptyArena(true);
    const tracker = placed(state, 'tracker', 1.2);
    play(state, LOCKS_AT + 0.05);
    expect(tracker.move.name).toBe('slash');
    const { hero } = state;
    // About 50° off the way it faces, in reach, once it has locked its aim: outside its cut.
    hero.x = hero.prevX = tracker.x - 0.8;
    hero.y = hero.prevY = tracker.y + 0.95;
    const events = play(state, TRACKER.windUp + 0.05);
    expect(events.some((e) => e.type === 'Swung' && e.actorId === tracker.id)).toBe(true);
    expect(hurt(events)).toEqual([]);
    expect(SLASH.arc!).toBeLessThanOrEqual(0.7);
  });

  it('always drops the plasma blade, thrown out past where it falls, away from U-7, with the arena\'s carriers off', () => {
    const state = emptyArena();
    play(state, DT, [{ type: 'arenaCarriers', every: 0 }]);
    const tracker = placed(state, 'tracker', 3);
    play(state, DT);
    expect(isCarrier(tracker)).toBe(true);
    damageEnemy(state, tracker, 1e6, false, 0, 0, 0, []);
    play(state, 0.1);
    expect(floorParts(state).map((p) => p.part)).toEqual(['plasmaBlade']);
    const [blade] = floorParts(state);
    expect(dist(blade!.x, blade!.y, tracker.x, tracker.y)).toBeCloseTo(wreckSettings(state)!.partThrow, 1);
    expect(dist(blade!.x, blade!.y, state.hero.x, state.hero.y)).toBeGreaterThan(dist(tracker.x, tracker.y, state.hero.x, state.hero.y));
  });

  it('lies as a wreck U-7 can\'t Link onto: no Link offered, and a Link press does nothing', () => {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', 1.5);
    play(state, DT, [{ type: 'arenaSwitch', name: 'machinesFight', on: false }]);
    damageEnemy(state, tracker, 1e6, false, 0, 0, 0, []);
    play(state, DT);
    expect(isWreck(tracker)).toBe(true);
    expect(freeAllySlot(state)).toBe(true);
    expect(canLinkOnto(state, tracker)).toBe(false);
    expect(linkableWreck(state)).toBeNull();
    const events = play(state, 2, [{ type: 'link' }, { type: 'move', name: 'link', enemyId: tracker.id }]);
    expect(events.filter((e) => e.type === 'Signal' && e.name.startsWith('link'))).toEqual([]);
    expect(currentLevel(state).allies).toEqual([]);
  });

  it('leaves an ordinary machine\'s wreck beside it Linkable', () => {
    const state = emptyArena();
    play(state, DT, [{ type: 'arenaSwitch', name: 'machinesFight', on: false }]);
    const tracker = placed(state, 'tracker', 1.2);
    const crawler = placed(state, 'crawler', 1.6, 0.8);
    for (const e of [tracker, crawler]) damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
    play(state, DT);
    expect(linkableWreck(state)).toBe(crawler);
    play(state, 2, [{ type: 'link' }]);
    expect(currentLevel(state).allies.map((a) => a.kind)).toEqual(['crawler']);
  });
});

describe('the tracker\'s cuts', () => {
  /** The tracker, its leap put off, `ahead` tiles east of U-7, facing it, its next cut the thrust if `thrust`. */
  function facing(state: GameState, ahead: number, thrust = false): Enemy {
    const tracker = placed(state, 'tracker', ahead);
    tracker.memory.leapCooldown = 60;
    if (thrust) tracker.memory.comboBlows = 1;
    return tracker;
  }

  /** How far the tracker stands from U-7 as it starts winding up its next cut, and which it is. */
  function windsUpAt(state: GameState, tracker: Enemy): { name: string; distance: number } {
    for (let i = 0; i < 3 / DT && !windingUp(tracker); i++) play(state, DT);
    expect(windingUp(tracker)).toBe(true);
    return { name: tracker.move.name, distance: dist(tracker.x, tracker.y, state.hero.x, state.hero.y) };
  }

  /** A cut's blow, U-7 moved to `place` as the tracker has held its aim; whether it was hurt, and that it swung. */
  function cutWith(place: (tracker: Enemy) => { x: number; y: number }, thrust = false, at = LOCKS_AT + 0.05): boolean {
    const state = emptyArena(true);
    const tracker = facing(state, 1.2, thrust);
    play(state, at);
    expect(windingUp(tracker)).toBe(true);
    const { x, y } = place(tracker);
    Object.assign(state.hero, { x, y, prevX: x, prevY: y });
    const events = play(state, TRACKER.windUp - at + 0.05);
    expect(events.some((e) => e.type === 'Swung' && e.actorId === tracker.id)).toBe(true);
    return hurt(events).length > 0;
  }

  /** `distance` tiles straight ahead of the tracker, the way it faces. */
  const ahead = (distance: number) => (t: Enemy) => {
    const length = Math.hypot(t.facingX, t.facingY);
    return { x: t.x + (t.facingX / length) * distance, y: t.y + (t.facingY / length) * distance };
  };

  it('gives each cut its own reach and arc, the thrust reaching further and narrower than the slash', () => {
    expect(THRUST.reach).toBeGreaterThan(SLASH.reach);
    expect(THRUST.arc!).toBeLessThan(SLASH.arc!);
    expect(SLASH.reach).toBeGreaterThan(TRACKER.range + TRACKER.radius);
  });

  it('steps in until the blade\'s tip reaches U-7\'s middle for the cut it\'s about to make, and no nearer', () => {
    const state = emptyArena();
    const tracker = facing(state, (TRACKER.brain!.leap as LeapSettings).minRange - 0.1);
    const slash = windsUpAt(state, tracker);
    expect(slash.name).toBe('slash');
    expect(slash.distance).toBeLessThanOrEqual(SLASH.reach + 1e-6);
    expect(slash.distance).toBeGreaterThan(SLASH.reach - 0.1);
    play(state, TRACKER.windUp + 0.05);
    // Backed off past the slash's reach as it lands, but within the thrust's: the thrust comes from there.
    const back = (SLASH.reach + THRUST.reach) / 2;
    Object.assign(state.hero, { x: tracker.x - back, prevX: tracker.x - back, y: tracker.y, prevY: tracker.y });
    const thrust = windsUpAt(state, tracker);
    expect(thrust.name).toBe('thrust');
    expect(thrust.distance).toBeCloseTo(back, 5);
  });

  it('lands a blow with the tip at the measured reach, or a little past it within the grace, and misses clearly past it', () => {
    for (const [thrust, attack] of [[false, SLASH], [true, THRUST]] as const) {
      const r = unrecalledContent().hero.radius;
      expect(cutWith(ahead(attack.reach), thrust), 'at its middle').toBe(true);
      expect(cutWith(ahead(attack.reach + r), thrust), 'at its skin').toBe(true);
      expect(cutWith(ahead(attack.reach + r + attack.grace * 0.8), thrust), 'within the grace').toBe(true);
      expect(cutWith(ahead(attack.reach + r + attack.grace + 0.2), thrust), 'clearly past').toBe(false);
    }
  });

  it('follows U-7 stepping aside early in its wind-up, cutting it, but holds its aim once locked, a late step escaping', () => {
    // About 50° round from where it faces, at the slash's reach: outside its cut unless it turns to follow.
    const aside = (t: Enemy) => ({ x: t.x - Math.cos(0.87) * SLASH.reach, y: t.y + Math.sin(0.87) * SLASH.reach });
    expect(cutWith(aside, false, 0.05)).toBe(true);
    expect(cutWith(aside, false, LOCKS_AT + 0.05)).toBe(false);
    // The thrust's narrow point escapes a smaller late step aside.
    const step = (t: Enemy) => ({ x: t.x - THRUST.reach, y: t.y + 0.75 });
    expect(cutWith(step, true, 0.05)).toBe(true);
    expect(cutWith(step, true, LOCKS_AT + 0.05)).toBe(false);
  });
});

describe('the tracker\'s moves', () => {
  interface Seen { name: string; clip: string | null; startedAt: number; length: number; open: boolean }

  /**
   * U-7 circling the tracker at `radius` tiles, `turnRate` radians a second, over open floor, for `seconds`; each move
   * the tracker starts, and where U-7 stood, as an angle off the tracker's facing, as each blow started.
   */
  function circled(radius: (t: number) => number, turnRate: number, seconds: number): { moves: Seen[]; blowsOff: number[] } {
    const state = emptyArena();
    const tracker = placed(state, 'tracker', radius(0));
    // Hunting U-7 down, as a called hunter does, so its leash never ends the fight as it's led about.
    tracker.hunting = true;
    const moves: Seen[] = [];
    const blowsOff: number[] = [];
    const { map } = currentLevel(state).level;
    let angle = Math.PI;
    play(state, seconds, [], () => {
      noteMove();
      angle += turnRate * DT;
      const r = radius(state.time);
      const x = tracker.x + Math.cos(angle) * r;
      const y = tracker.y + Math.sin(angle) * r;
      if (!isBlocked(map, x, y, state.hero.r)) Object.assign(state.hero, { x, y, prevX: x, prevY: y, path: null });
    });
    return { moves, blowsOff };

    function noteMove(): void {
      const { move } = tracker;
      if (move.startedAt === moves.at(-1)?.startedAt && move.name === moves.at(-1)?.name) return;
      moves.push({ name: move.name, clip: move.clip, startedAt: move.startedAt, length: move.length, open: move.open });
      if (move.name !== 'slash' && move.name !== 'thrust') return;
      const to = Math.atan2(state.hero.y - tracker.y, state.hero.x - tracker.x);
      const facing = Math.atan2(tracker.facingY, tracker.facingX);
      blowsOff.push(Math.abs(Math.atan2(Math.sin(to - facing), Math.cos(to - facing))));
    }
  }

  /** In reach for three seconds, then at middle range for three, and so on. */
  const nearThenFar = (t: number) => (Math.floor(t / 3) % 2 === 0 ? 1.3 : 4.5);

  it('never starts a new move before the one it\'s in has run its full length, unless it\'s open-ended', () => {
    const { moves } = circled(nearThenFar, 0.8, 18);
    const seen = new Set(moves.map((m) => m.name));
    for (const name of ['slash', 'thrust', 'walk', 'crouch', 'flight', 'recover']) expect(seen.has(name), name).toBe(true);
    for (let k = 1; k < moves.length; k++) {
      const [was, now] = [moves[k - 1]!, moves[k]!];
      if (!was.open) expect(now.startedAt, `${was.name} then ${now.name}`).toBeGreaterThanOrEqual(was.startedAt + was.length - 1e-6);
    }
  });

  it('turns to U-7 circling it, starting each blow only facing U-7, never striking at the air', () => {
    // Circled slower than it comes round, and faster, so U-7 only now and then passes in front of it.
    for (const turnRate of [0.8, TRACKER.turnSpeed! * 1.5]) {
      const { moves, blowsOff } = circled(() => 1.3, turnRate, 10);
      const turns = moves.filter((m) => m.name === 'turn').length;
      expect(turns, `${turnRate} rad/s`).toBeGreaterThan(0);
      expect(blowsOff.length).toBeGreaterThan(0);
      for (const off of blowsOff) expect(off).toBeLessThanOrEqual(SLASH.arc! / 2 + 1e-6);
    }
  });

  it('plays each move\'s own clip, and the base pose for its open-ended moves', () => {
    const { moves } = circled(nearThenFar, 0.8, 18);
    const own: Record<string, string | null> = {
      walk: null, wait: null, turn: null, aim: null, scan: null,
      slash: 'slash', thrust: 'thrust', crouch: LEAP_CLIPS.crouch, flight: LEAP_CLIPS.flight, recover: LEAP_CLIPS.land,
    };
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) expect(m.clip, m.name).toBe(own[m.name]);
  });
});

describe('calling a hunter', () => {
  it('calls the tracker alone onto open floor 5 to 6 tiles from U-7, clear of the crowds, coming for it', () => {
    const state = createGameState(unrecalledContent(), 1);
    const ls = currentLevel(state);
    const before = ls.enemies.length;
    play(state, DT, [{ type: 'callHunter', kind: 'tracker' }]);
    const called = ls.enemies.slice(before);
    expect(called.map((e) => e.kind)).toEqual(['tracker']);
    const { hero } = state;
    for (const e of called) {
      expect(dist(e.x, e.y, hero.x, hero.y)).toBeGreaterThanOrEqual(4.8);
      expect(dist(e.x, e.y, hero.x, hero.y)).toBeLessThanOrEqual(6.3);
      expect(isBlocked(ls.level.map, e.x, e.y, e.r)).toBe(false);
      for (const crowd of ls.crowds) for (const s of crowd.spawns) expect(dist(s.x, s.y, e.x, e.y)).toBeGreaterThan(4);
      expect(e.mode).toBe('chase');
    }
  });

  it('hunts U-7 however far it runs, never giving up the chase or going home to heal', () => {
    const state = emptyArena();
    play(state, DT, [{ type: 'callHunter', kind: 'tracker' }]);
    const [tracker] = currentLevel(state).enemies;
    tracker!.hp = tracker!.maxHp / 2;
    const { hero } = state;
    const leash = state.rules.leash.distance;
    hero.x = hero.prevX = tracker!.x + (hero.x > tracker!.x ? 1 : -1) * (leash + 6);
    const events = play(state, 4);
    expect(events.filter((e) => e.type === 'EnemyGaveUp')).toEqual([]);
    expect(tracker!.mode).toBe('chase');
    expect(tracker!.hp).toBe(tracker!.maxHp / 2);
  });

  it('calls nothing for a machine that isn\'t a hunter', () => {
    const state = createGameState(unrecalledContent(), 1);
    const before = currentLevel(state).enemies.length;
    play(state, DT, [{ type: 'callHunter', kind: 'crawler' }]);
    expect(currentLevel(state).enemies.length).toBe(before);
  });

  it('brings it in no more once it falls, as it belongs to no crowd', () => {
    const state = emptyArena();
    play(state, DT, [{ type: 'callHunter', kind: 'tracker' }]);
    const ls = currentLevel(state);
    for (const e of ls.enemies) damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
    play(state, 40);
    expect(ls.enemies).toEqual([]);
  });

  it('takes it away on Reset crowds, leaving the crowds as they started', () => {
    const state = createGameState(unrecalledContent(), 1);
    const ls = currentLevel(state);
    const crowdKinds = ls.enemies.map((e) => e.kind);
    play(state, DT, [{ type: 'callHunter', kind: 'tracker' }]);
    play(state, DT, [{ type: 'resetCrowds' }]);
    expect(ls.enemies.map((e) => e.kind)).toEqual(crowdKinds);
  });
});

describe('the arena\'s machines', () => {
  it('carry no parts unless the carriers are set', () => {
    const state = createGameState(unrecalledContent(), 1);
    play(state, 0.5);
    const machines = currentLevel(state).enemies;
    expect(machines.length).toBeGreaterThan(10);
    expect(machines.filter(isCarrier)).toEqual([]);
  });
});
