import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../engine/core/math';
import { hurtHero } from '../rules/combat';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, ofType, TEST_HERO, withBehaviours } from '../rules/testing';
import { unrecalledStep } from '../step';
import { BASIC, BASIC_ATTACK, lunging, type BasicAttackSettings } from './basic-attack';
import { bladeOut, CHAINS, COMBO_SIGNALS, type ChainName, type ComboSettings, type HitSettings } from './combo';
import { edgeGap, SWING_SIGNALS } from './combo-blows';
import { DASH, dashCommand, type DashSettings } from './dash';
import { newUnrecalledData, unrecalled } from './unrecalled-state';

const FIST: HitSettings = {
  swingSeconds: 0.3, windUp: 0.1, rooted: 0.1, reach: 0.4, arc: 120, power: 1, knockback: 0, charge: 1, stepIn: 0, recoil: 0,
};
const BLADE: HitSettings = { ...FIST, blade: true, reach: 0.8, arc: 160 };
const PUNCH: BasicAttackSettings = { ...FIST, aim: { cone: 120, range: 2.5 } };
const combo = (chain: ChainName = 'full'): ComboSettings => ({
  chain, resetAfter: 0.8, tempo: 1, bladeReach: 1, finisherPower: 1,
  hits: {
    hook: { ...FIST, power: 2 },
    slashA: { ...BLADE },
    sweepB: { ...BLADE, arc: 200 },
    slamC: { ...BLADE, arc: 360, radius: 1.9, power: 3 },
    flurry: { ...BLADE, arc: 180, hitTimes: [0.2, 0.4, 0.6] },
    lunge: { ...BLADE, reach: 1.8, lunge: { distance: 2, speed: 10, cutWithin: 0.35 } },
  },
});
const DASH_SETTINGS: DashSettings = { distance: 3, speed: 15, unharmed: 0.25, cooldown: 0.6 };
const PRESS: Command = { type: 'attackNearest' };

const HERO_X = 8.5;
const HERO_Y = 8.5;
/** From U-7's middle to a test machine's when their edges are `gap` apart. */
const apart = (gap: number) => gap + TEST_HERO.radius + 0.3;

/**
 * U-7 bare-handed, facing east, with the combo (`settings`), its damage always 10 and never critical, and dummies
 * (which never fight back) at these offsets.
 */
function ring(offsets: Vec2[], settings = combo(), rows = Array.from({ length: 20 }, () => '.'.repeat(20))) {
  const state = withBehaviours(
    arena(rows, { x: HERO_X, y: HERO_Y }, [], 1, {
      ...TEST_HERO,
      damage: [10, 10],
      melee: { ...TEST_HERO.melee, critChance: 0, attack: { [BASIC_ATTACK]: { ...PUNCH, aim: { ...PUNCH.aim }, combo: settings } } },
      moves: { dash: DASH_SETTINGS },
    }),
    { weaponAttacks: { [BASIC_ATTACK]: BASIC }, heroMoves: { dash: DASH } },
  );
  state.game = newUnrecalledData();
  const dummies = offsets.map((o) => makeEnemy(state, 'dummy', HERO_X + o.x, HERO_Y + o.y, 1));
  currentLevel(state).enemies.push(...dummies);
  return { state, dummies, settings: (state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings).combo! };
}

/** Plays U-7's own step for a while, sending `commands` on the first step, or on every step when `held`. */
function play(state: GameState, seconds: number, commands: Command[] = [], held = false): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    events.push(...unrecalledStep(state, { commands: i === 0 || held ? [...commands] : [], held: null, steer: null }, DT));
  }
  return events;
}

const signals = (events: SimEvent[], name: string) => ofType(events, 'Signal').filter((s) => s.name === name);
const hits = (events: SimEvent[]) => signals(events, SWING_SIGNALS.swung).map((s) => s.kind);
const damage = (events: SimEvent[], e: Enemy) => ofType(events, 'EnemyDamaged').filter((d) => d.enemyId === e.id).map((d) => d.amount);

/** Presses attack once, then waits long enough for any test hit to end but not for the chain to start again. */
const pressAndWait = (state: GameState) => play(state, 0.9, [PRESS]);

/** A room with a wall down this column, east of U-7. */
const walledAt = (column: number) => Array.from({ length: 20 }, () => '.'.repeat(column) + '#' + '.'.repeat(19 - column));

/** How far apart U-7's edge and `e`'s are, below 0 where they overlap. */
const gapBetween = (state: GameState, e: Enemy) => Math.hypot(e.x - state.hero.x, e.y - state.hero.y) - state.hero.r - e.r;

/**
 * Straight to the lunge chain's lunge, pressed once and played out: what happened, where U-7 started it, and how far
 * U-7's edge was from each living machine's on the step it stopped.
 */
function lunge(state: GameState) {
  play(state, DT);
  unrecalled(state).combo.step = 2;
  const x = state.hero.x;
  const events: SimEvent[] = [];
  let gapsAtEnd: number[] = [];
  for (let i = 0; i < Math.round(0.8 / DT); i++) {
    const wasLunging = lunging(state);
    events.push(...unrecalledStep(state, { commands: i === 0 ? [PRESS] : [], held: null, steer: null }, DT));
    if (wasLunging && !lunging(state)) {
      gapsAtEnd = currentLevel(state).enemies.filter((e) => !e.dead).map((e) => gapBetween(state, e));
    }
  }
  return { events, x, gapsAtEnd };
}

describe('the combo', () => {
  it('plays each chain\'s hits in order, one a press, then starts it again', () => {
    for (const chain of Object.keys(CHAINS) as ChainName[]) {
      const { state } = ring([{ x: apart(0.2), y: 0 }], combo(chain));
      const played: unknown[] = [];
      for (let k = 0; k < CHAINS[chain].length + 1; k++) played.push(...hits(pressAndWait(state)));
      expect(played, chain).toEqual([...CHAINS[chain], CHAINS[chain][0]]);
    }
  });

  it('goes on to the next hit each time U-7 can swing while attack is held', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    const played = hits(play(state, 1.25, [PRESS], true));
    expect(played).toEqual(['punch', 'hook', 'slashA', 'sweepB', 'slamC']);
  });

  it('starts the chain again after its finisher while attack is held, folding the blade away as the finisher ends', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    const events = play(state, 1.95, [PRESS], true);
    expect(hits(events)).toEqual(['punch', 'hook', 'slashA', 'sweepB', 'slamC', 'punch', 'hook']);
    const order = ofType(events, 'Signal').map((s) => (s.name === SWING_SIGNALS.swung ? s.kind : s.name));
    const ins = order.flatMap((name, k) => (name === COMBO_SIGNALS.bladeIn ? [k] : []));
    expect(ins).toHaveLength(1);
    expect(ins[0]).toBeGreaterThan(order.indexOf(COMBO_SIGNALS.slammed));
    expect(ins[0]).toBeLessThan(order.lastIndexOf('punch'));
    expect(bladeOut(state)).toBe(false);
  });

  it('starts again and folds the blade away when U-7 takes a weapon in hand', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    for (let k = 0; k < 3; k++) pressAndWait(state);
    expect(bladeOut(state)).toBe(true);
    state.rules.hero.weapons = { pipe: { attack: {} } };
    state.hero.weapon = 'pipe';
    const armed = play(state, DT);
    expect(signals(armed, COMBO_SIGNALS.bladeIn)).toHaveLength(1);
    expect([bladeOut(state), unrecalled(state).combo.step]).toEqual([false, 0]);
  });

  it('plays a newly chosen chain from its first hit, folding the blade away', () => {
    const { state, settings } = ring([{ x: apart(0.2), y: 0 }]);
    for (let k = 0; k < 3; k++) pressAndWait(state);
    expect([bladeOut(state), unrecalled(state).combo.step]).toEqual([true, 3]);
    settings.chain = 'short';
    const pressed = play(state, DT, [PRESS]);
    expect(hits(pressed)).toEqual(['punch']);
    expect(signals(pressed, COMBO_SIGNALS.bladeIn)).toHaveLength(1);
    expect(bladeOut(state)).toBe(false);
  });

  it('starts again from its first hit after a while without attacking, and folds the blade away', () => {
    const { state, settings } = ring([{ x: apart(0.2), y: 0 }]);
    for (let k = 0; k < 3; k++) play(state, 0.35, [PRESS]);
    expect(bladeOut(state)).toBe(true);
    const waited = play(state, settings.resetAfter + 0.1);
    expect(signals(waited, COMBO_SIGNALS.bladeIn)).toHaveLength(1);
    expect(bladeOut(state)).toBe(false);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['punch']);
  });

  it('keeps going with a press just inside the reset time', () => {
    const { state, settings } = ring([{ x: apart(0.2), y: 0 }]);
    play(state, 0.2, [PRESS]);
    play(state, settings.resetAfter - 0.05);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['hook']);
  });

  it('keeps its place through a dash that cuts a hit short', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.2), y: 0 }]);
    play(state, 0.35, [PRESS]);
    play(state, DT, [PRESS]);
    const dashing = play(state, 0.3, [dashCommand()]);
    expect(damage(dashing, machine!)).toEqual([]);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['hook']);
  });

  it('keeps its place when U-7 is hit', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    play(state, 0.35, [PRESS]);
    play(state, 0.35, [PRESS]);
    hurtHero(state, 5, []);
    play(state, 0.1);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['slashA']);
  });

  it('brings the blade out as its first blade hit starts, over that hit\'s wind-up, and folds it away once the finisher is over', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }], combo('short'));
    const events: SimEvent[] = [];
    const punch = pressAndWait(state);
    // Never out for the punch before it.
    expect(signals(punch, COMBO_SIGNALS.bladeOut)).toEqual([]);
    events.push(...punch);
    for (let k = 0; k < 2; k++) events.push(...pressAndWait(state));
    const outs = signals(events, COMBO_SIGNALS.bladeOut);
    const ins = signals(events, COMBO_SIGNALS.bladeIn);
    expect([outs.length, ins.length]).toEqual([1, 1]);
    expect(outs[0]!.actorId).toBe(state.hero.id);
    const order = ofType(events, 'Signal').map((s) => (s.name === SWING_SIGNALS.swung ? s.kind : s.name));
    // Out as the slash starts, carrying its wind-up; in only after the slam's blow.
    expect(order.indexOf(COMBO_SIGNALS.bladeOut)).toBe(order.indexOf('slashA') - 1);
    expect(outs[0]!.seconds).toBeCloseTo(combo('short').hits.slashA.windUp, 9);
    expect(order.indexOf(COMBO_SIGNALS.bladeIn)).toBeGreaterThan(order.indexOf(COMBO_SIGNALS.slammed));
  });

  it('tells the look each hit\'s kind as it swings and as it lands', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    play(state, 0.35, [PRESS]);
    const events = play(state, 0.35, [PRESS]);
    expect(signals(events, SWING_SIGNALS.landed).map((s) => s.kind)).toEqual(['hook']);
  });

  it('lands each hit\'s blow its wind-up after the swing starts', () => {
    const settings = combo();
    settings.hits.hook.windUp = 0.2;
    settings.hits.slashA.windUp = 0.15;
    const { state } = ring([{ x: apart(0.2), y: 0 }], settings);
    for (const windUp of [FIST.windUp, 0.2, 0.15]) {
      let swungAt = -1;
      let landedAt = -1;
      for (let i = 0; i < Math.round(0.5 / DT); i++) {
        const events = unrecalledStep(state, { commands: i === 0 ? [PRESS] : [], held: null, steer: null }, DT);
        const swung = signals(events, SWING_SIGNALS.swung)[0];
        if (swung) {
          swungAt = i * DT;
          expect(swung.seconds).toBeCloseTo(windUp, 9);
        }
        if (landedAt < 0 && signals(events, SWING_SIGNALS.landed).length > 0) landedAt = i * DT;
      }
      expect(landedAt - swungAt).toBeGreaterThanOrEqual(windUp - 1e-9);
      expect(landedAt - swungAt).toBeLessThan(windUp + 2 * DT);
    }
  });

  it('slashes wider and further with the blade, catching two machines beside U-7 the punch misses', () => {
    const side = (70 * Math.PI) / 180;
    const offsets = [
      { x: apart(0.2), y: 0 },
      { x: Math.cos(side) * apart(0.6), y: Math.sin(side) * apart(0.6) },
      { x: Math.cos(-side) * apart(0.6), y: -Math.sin(side) * apart(0.6) },
    ];
    const { state, dummies: [, left, right] } = ring(offsets, combo('short'));
    const punched = play(state, 0.35, [PRESS]);
    expect([damage(punched, left!), damage(punched, right!)]).toEqual([[], []]);
    const slashed = play(state, 0.35, [PRESS]);
    expect(hits(slashed)).toEqual(['slashA']);
    expect([damage(slashed, left!), damage(slashed, right!)]).toEqual([[10], [10]]);
  });

  it('slams down ahead of U-7, under a dome whose radius covers every machine it hits, behind U-7 too', () => {
    const offsets: Vec2[] = [];
    for (let gx = -3; gx <= 3; gx++) {
      for (let gy = -3; gy <= 3; gy++) {
        const offset = { x: gx * 0.7, y: gy * 0.7 };
        if (Math.hypot(offset.x, offset.y) > 0.65) offsets.push(offset);
      }
    }
    const { state, dummies } = ring(offsets, combo('quick'));
    play(state, DT);
    unrecalled(state).combo.step = 1;
    const { x } = state.hero;
    const events = play(state, 0.35, [PRESS]);
    const [slammed] = signals(events, COMBO_SIGNALS.slammed);
    const { radius } = slammed!;
    expect(slammed!.x).toBeGreaterThan(x);
    expect(radius).toBe(1.9);
    const hit = dummies.filter((d) => damage(events, d).length > 0);
    expect(hit.some((d) => d.x < x)).toBe(true);
    for (const d of dummies) {
      const within = Math.hypot(d.x - slammed!.x, d.y - slammed!.y) <= radius!;
      expect([d.id, hit.includes(d)]).toEqual([d.id, within]);
    }
  });

  it('lands an empty slam as a slam, never as a miss', () => {
    const { state } = ring([], combo('quick'));
    play(state, DT);
    unrecalled(state).combo.step = 1;
    const events = play(state, 0.35, [PRESS]);
    expect(hits(events)).toEqual(['slamC']);
    expect(signals(events, COMBO_SIGNALS.slammed)).toHaveLength(1);
    expect(signals(events, SWING_SIGNALS.missed)).toEqual([]);
  });

  it('slams down on every machine whose middle is within its radius of where it lands, any way round, and none further', () => {
    const settings = combo('quick');
    const { state, dummies: [ahead, behind, beside, far] } = ring([
      { x: apart(0.3), y: 0 },
      { x: -0.45, y: 0.2 },
      { x: 1.1, y: 1.3 },
      { x: 1.1 + 2.3, y: 0 },
    ], settings);
    play(state, 0.35, [PRESS]);
    const events = play(state, 0.35, [PRESS]);
    expect(hits(events)).toEqual(['slamC']);
    expect(signals(events, COMBO_SIGNALS.slammed)).toHaveLength(1);
    expect([ahead, behind, beside, far].map((d) => damage(events, d!))).toEqual([[30], [30], [30], []]);
  });

  it('deals the flurry\'s blows one after another at its hit times', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.3), y: 0 }], combo('flurry'));
    play(state, 0.35, [PRESS]);
    play(state, 0.35, [PRESS]);
    const landedAt: number[] = [];
    for (let i = 0; i < Math.round(1 / DT); i++) {
      const events = unrecalledStep(state, { commands: i === 0 ? [PRESS] : [], held: null, steer: null }, DT);
      if (damage(events, machine!).length > 0) landedAt.push(i * DT);
    }
    expect(landedAt).toHaveLength(4);
    const expected = [0.1, 0.3, 0.5, 0.7];
    landedAt.forEach((t, k) => expect(t).toBeCloseTo(expected[k]!, 1));
  });

  it('lunges U-7 forward its distance, cutting each machine it passes once', () => {
    // Beside its way, so it passes them rather than running into them, and out of its aim, so it lunges straight ahead.
    const { state, dummies: [first, second] } = ring([{ x: 1, y: 0.75 }, { x: 1.8, y: -0.75 }], combo('lunge'));
    (state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings).aim.range = 0.5;
    const { events, x } = lunge(state);
    expect(hits(events)).toEqual(['lunge']);
    expect(state.hero.x - x).toBeCloseTo(2, 5);
    expect([damage(events, first!).length, damage(events, second!).length]).toEqual([1, 1]);
  });

  it('lunges through a machine straight ahead, cutting it, and ends past it', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.3), y: 0 }], combo('lunge'));
    const { events, x } = lunge(state);
    expect(damage(events, machine!)).toEqual([10]);
    expect(state.hero.x - x).toBeCloseTo(2, 5);
    expect(edgeGap(state.hero, machine!)).toBeGreaterThan(0);
    expect(state.hero.x).toBeGreaterThan(machine!.x);
  });

  it('lunges through two machines in a row, cutting each once', () => {
    const { state, dummies: [first, second] } = ring([{ x: apart(0.3), y: 0 }, { x: apart(0.3) + 0.7, y: 0 }], combo('lunge'));
    const { events } = lunge(state);
    expect([damage(events, first!), damage(events, second!)]).toEqual([[10], [10]]);
    expect(state.hero.x).toBeGreaterThan(second!.x);
  });

  it('stops a lunge at a wall, and plays it the same every time', () => {
    const lungeAt = () => {
      const { state } = ring([], combo('lunge'), walledAt(10));
      lunge(state);
      return state.hero.x;
    };
    const x = lungeAt();
    expect(x + TEST_HERO.radius).toBeLessThanOrEqual(10 + 1e-9);
    expect(x + TEST_HERO.radius).toBeGreaterThan(10 - 0.1);
    expect(lungeAt()).toBe(x);
  });

  it('never ends a lunge inside a machine: on just past it, or back short of it at a wall', () => {
    const layouts: { offsets: Vec2[]; rows?: string[] }[] = [
      { offsets: [{ x: 2, y: 0 }] },
      { offsets: [{ x: 1.9, y: 0.1 }] },
      { offsets: [{ x: 2.2, y: -0.2 }] },
      { offsets: [{ x: 1.9, y: 0 }, { x: 2.5, y: 0.05 }] },
      { offsets: [{ x: apart(0.3), y: 0 }], rows: walledAt(10) },
    ];
    for (const { offsets, rows } of layouts) {
      const { state } = ring(offsets, combo('lunge'), rows);
      // Checked on the step the lunge ends, as the bodies' push apart closes only part of an overlap in a step.
      const { gapsAtEnd } = lunge(state);
      expect(gapsAtEnd, JSON.stringify(offsets)).toHaveLength(offsets.length);
      for (const gap of gapsAtEnd) expect(gap, JSON.stringify(offsets)).toBeGreaterThan(0);
    }
  });

  it('times every hit by its tempo, reaches further by its blade reach, and hits harder by its finisher power', () => {
    const settings = { ...combo('short'), tempo: 2, bladeReach: 1.5, finisherPower: 2 };
    const { state, dummies: [machine] } = ring([{ x: apart(1.1), y: 0 }], settings);
    // Straight to the slash, 1.1 tiles off: out of the blade's own reach of 0.8, within 1.5 times it, so it slashes
    // where it stands.
    play(state, DT);
    unrecalled(state).combo.step = 1;
    const x = state.hero.x;
    const slashed = play(state, 0.7, [PRESS]);
    expect(signals(slashed, SWING_SIGNALS.swung)[0]!.seconds).toBeCloseTo(BLADE.windUp * 2, 9);
    expect(state.hero.x).toBe(x);
    expect(damage(slashed, machine!)).toEqual([10]);
    expect(damage(play(state, 0.8, [PRESS]), machine!)).toEqual([60]);
  });
});
