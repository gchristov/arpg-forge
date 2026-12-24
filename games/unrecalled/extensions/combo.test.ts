import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../engine/core/math';
import { isSolidAt } from '../../../engine/world/tile-map';
import { hurtHero } from '../rules/combat';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, ofType, TEST_HERO, withBehaviours } from '../rules/testing';
import { unrecalledStep } from '../step';
import { BASIC, BASIC_ATTACK, type BasicAttackSettings } from './basic-attack';
import {
  bladeOut, COMBO_HITS, COMBO_SIGNALS, FIST_HITS, landsAsCut, type ComboSettings, type HitKind, type HitSettings,
} from './combo';
import { SWING_SIGNALS } from './combo-blows';
import { DASH, dashCommand } from './dash';
import { DASH_SETTINGS, wearing } from './parts-testing';
import { takeAllOff } from './parts';
import { newUnrecalledData, unrecalled } from './unrecalled-state';

const FIST: HitSettings = {
  swingSeconds: 0.3, windUp: 0.1, rooted: 0.1, reach: 0.4, arc: 120, power: 1, knockback: 0, stepIn: 0, recoil: 0,
};
const BLADE: HitSettings = { ...FIST, blade: true, reach: 0.8, arc: 160 };
const PUNCH: BasicAttackSettings = { ...FIST, aim: { cone: 120, range: 2.5 } };
const combo = (): ComboSettings => ({
  resetAfter: 0.8, timeScale: 1, bladeReach: 1, bladePower: 1, finisherPower: 1,
  hits: {
    hook: { ...FIST, power: 2 },
    slashA: { ...BLADE },
    sweepB: { ...BLADE, arc: 200 },
    slam: { ...FIST, reach: 0.8, arc: 360, radius: 1.9, power: 3 },
  },
});
const PRESS: Command = { type: 'attackNearest' };

const HERO_X = 8.5;
const HERO_Y = 8.5;
/** From U-7's middle to a test machine's when their edges are `gap` apart. */
const apart = (gap: number) => gap + TEST_HERO.radius + 0.3;

/**
 * U-7 bare-handed, facing east, with the combo (`settings`), its damage always 10 and never critical, and dummies
 * (which never fight back) at these offsets, in an open room or one laid out by `rows`.
 */
function ring(offsets: Vec2[], settings = combo(), rows = Array.from({ length: 20 }, () => '.'.repeat(20))) {
  const state = withBehaviours(
    arena(rows, { x: HERO_X, y: HERO_Y }, [], 1, {
      ...TEST_HERO,
      damage: [10, 10],
      melee: { ...TEST_HERO.melee, critChance: 0, attack: { [BASIC_ATTACK]: { ...PUNCH, aim: { ...PUNCH.aim }, combo: settings } } },
      moves: { dash: { ...DASH_SETTINGS } },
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

/** Presses attack once, then waits long enough for any test hit to end but not for the combo to start again. */
const pressAndWait = (state: GameState) => play(state, 0.9, [PRESS]);

/** Where the combo is put so the next press plays `kind`, of the fists' combo or else of `of`. */
const stepOf = (kind: HitKind, of: readonly HitKind[] = FIST_HITS) => of.indexOf(kind);

describe('the combo', () => {
  it('plays its hits in order, one a press, then starts again', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    const played: unknown[] = [];
    for (let k = 0; k < FIST_HITS.length + 1; k++) played.push(...hits(pressAndWait(state)));
    expect(played).toEqual(['punch', 'hook', 'slam', 'punch']);
  });

  it('goes on to the next hit each time U-7 can swing while attack is held', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    const played = hits(play(state, 0.65, [PRESS], true));
    expect(played).toEqual(['punch', 'hook', 'slam']);
  });

  it('starts again after its finisher while attack is held', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    const events = play(state, 1.25, [PRESS], true);
    expect(hits(events)).toEqual(['punch', 'hook', 'slam', 'punch', 'hook']);
  });

  it('sends only the swings\' own signals and the slam\'s', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    const names = new Set(ofType(play(state, 1.25, [PRESS], true), 'Signal').map((s) => s.name));
    expect([...names].sort()).toEqual([COMBO_SIGNALS.slammed, SWING_SIGNALS.landed, SWING_SIGNALS.swung].sort());
  });

  it('starts again from its first hit after a while without attacking', () => {
    const { state, settings } = ring([{ x: apart(0.2), y: 0 }]);
    for (let k = 0; k < 2; k++) play(state, 0.35, [PRESS]);
    play(state, settings.resetAfter + 0.1);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['punch']);
  });

  it('keeps going with a press just inside the reset time', () => {
    const { state, settings } = ring([{ x: apart(0.2), y: 0 }]);
    play(state, 0.2, [PRESS]);
    play(state, settings.resetAfter - 0.05);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['hook']);
  });

  it('keeps its place when U-7 is hit', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    play(state, 0.35, [PRESS]);
    play(state, 0.35, [PRESS]);
    hurtHero(state, 5, []);
    play(state, 0.1);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['slam']);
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
    settings.hits.slam.windUp = 0.15;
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

  it('slams down ahead of U-7, under a dome whose radius covers every machine it hits, behind U-7 too', () => {
    const offsets: Vec2[] = [];
    for (let gx = -3; gx <= 3; gx++) {
      for (let gy = -3; gy <= 3; gy++) {
        const offset = { x: gx * 0.7, y: gy * 0.7 };
        if (Math.hypot(offset.x, offset.y) > 0.65) offsets.push(offset);
      }
    }
    const { state, dummies } = ring(offsets);
    play(state, DT);
    unrecalled(state).combo.step = stepOf('slam');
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

  it('slams down short of a wall in its way, on open floor, and not on a machine behind the wall', () => {
    const walled = Array.from({ length: 20 }, () => `${'.'.repeat(9)}#${'.'.repeat(10)}`);
    const { state, dummies: [behind] } = ring([{ x: 2, y: 0 }], combo(), walled);
    play(state, DT);
    unrecalled(state).combo.step = stepOf('slam');
    const { x } = state.hero;
    const events = play(state, 0.35, [PRESS]);
    const [slammed] = signals(events, COMBO_SIGNALS.slammed);
    expect(hits(events)).toEqual(['slam']);
    expect(Math.hypot(behind!.x - slammed!.x, behind!.y - slammed!.y)).toBeLessThan(slammed!.radius!);
    expect(slammed!.x).toBeGreaterThan(x);
    expect(slammed!.x).toBeLessThan(9);
    expect(isSolidAt(currentLevel(state).level.map, slammed!.x, slammed!.y)).toBe(false);
    expect(damage(events, behind!)).toEqual([]);
  });

  it('tells the look how long each swing has after its blow until the next, and the finisher\'s power', () => {
    const settings = { ...combo(), finisherPower: 2 };
    settings.hits.hook.swingSeconds = 0.4;
    const { state } = ring([{ x: apart(0.2), y: 0 }], settings);
    const events = play(state, 0.9, [PRESS], true);
    const swings = signals(events, SWING_SIGNALS.swung);
    expect(swings.map((s) => s.kind)).toEqual(['punch', 'hook', 'slam']);
    const [punch, hook] = swings;
    expect(punch!.rest).toBeCloseTo(FIST.swingSeconds - FIST.windUp, 9);
    expect(hook!.rest).toBeCloseTo(0.4 - FIST.windUp, 9);
    expect(signals(events, COMBO_SIGNALS.slammed)[0]!.scale).toBe(2);
  });

  it('lands an empty slam as a slam, never as a miss', () => {
    const { state } = ring([]);
    play(state, DT);
    unrecalled(state).combo.step = stepOf('slam');
    const events = play(state, 0.35, [PRESS]);
    expect(hits(events)).toEqual(['slam']);
    expect(signals(events, COMBO_SIGNALS.slammed)).toHaveLength(1);
    expect(signals(events, SWING_SIGNALS.missed)).toEqual([]);
  });

  it('slams down on every machine whose middle is within its radius of where it lands, any way round, and none further', () => {
    const { state, dummies: [ahead, behind, beside, far] } = ring([
      { x: apart(0.3), y: 0 },
      { x: -0.45, y: 0.2 },
      { x: 1.1, y: 1.3 },
      { x: 1.1 + 2.3, y: 0 },
    ]);
    play(state, 0.35, [PRESS]);
    unrecalled(state).combo.step = stepOf('slam');
    const events = play(state, 0.35, [PRESS]);
    expect(hits(events)).toEqual(['slam']);
    expect(signals(events, COMBO_SIGNALS.slammed)).toHaveLength(1);
    expect([ahead, behind, beside, far].map((d) => damage(events, d!))).toEqual([[30], [30], [30], []]);
  });

  it('times every hit by its time scale and hits harder with the finisher by its finisher power', () => {
    const settings = { ...combo(), timeScale: 2, finisherPower: 2 };
    const { state, dummies: [machine] } = ring([{ x: apart(0.2), y: 0 }], settings);
    play(state, DT);
    unrecalled(state).combo.step = stepOf('hook');
    const hooked = play(state, 0.7, [PRESS]);
    expect(signals(hooked, SWING_SIGNALS.swung)[0]!.seconds).toBeCloseTo(FIST.windUp * 2, 9);
    expect(damage(hooked, machine!)).toEqual([20]);
    unrecalled(state).combo.step = stepOf('slam');
    expect(damage(play(state, 0.8, [PRESS]), machine!)).toEqual([60]);
  });
});

describe('the combo with the plasma blade worn', () => {
  it('swings the slam bare-handed, a power punch, while the blade isn\'t worn', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    const events: SimEvent[] = [];
    for (let k = 0; k < 3; k++) events.push(...pressAndWait(state));
    const slam = signals(events, SWING_SIGNALS.swung).find((e) => e.kind === 'slam')!;
    expect(slam.blade).toBeUndefined();
    expect(signals(events, COMBO_SIGNALS.bladeOut)).toEqual([]);
    const landed = signals(events, SWING_SIGNALS.landed).filter((e) => e.kind === 'slam');
    expect(landed).toHaveLength(1);
    expect([landed[0]!.blade, landsAsCut(landed[0]!)]).toEqual([undefined, false]);
  });

  it('lands the slam as a cut on each machine it hits while the blade is worn, as the blade\'s own hits do', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }, { x: apart(0.2), y: 0.8 }]);
    wearing(state, 'plasmaBlade');
    const events: SimEvent[] = [];
    for (let k = 0; k < COMBO_HITS.length; k++) events.push(...pressAndWait(state));
    const landed = signals(events, SWING_SIGNALS.landed);
    const slam = landed.filter((e) => e.kind === 'slam');
    expect(slam).toHaveLength(2);
    for (const blow of slam) expect([blow.blade, landsAsCut(blow)]).toEqual([true, true]);
    expect(landed.filter((e) => e.kind === 'punch' || e.kind === 'hook').every((e) => !landsAsCut(e))).toBe(true);
    expect(landed.filter((e) => e.kind === 'slashA' || e.kind === 'sweepB').every((e) => landsAsCut(e))).toBe(true);
  });

  it('plays five hits, the blade\'s slash and sweep between the hook and the slam, then starts again', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    wearing(state, 'plasmaBlade');
    const played: unknown[] = [];
    for (let k = 0; k < COMBO_HITS.length + 1; k++) played.push(...hits(pressAndWait(state)));
    expect(played).toEqual(['punch', 'hook', 'slashA', 'sweepB', 'slam', 'punch']);
  });

  it('goes on to the next hit each time U-7 can swing while attack is held, through all five', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    wearing(state, 'plasmaBlade');
    expect(hits(play(state, 1.25, [PRESS], true))).toEqual(['punch', 'hook', 'slashA', 'sweepB', 'slam']);
  });

  it('brings the blade out as the slash starts, over its wind-up, keeps it out for the slam, and folds it away after', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    wearing(state, 'plasmaBlade');
    const fists = [...pressAndWait(state), ...pressAndWait(state)];
    expect(signals(fists, COMBO_SIGNALS.bladeOut)).toEqual([]);
    const events: SimEvent[] = [];
    for (let k = 0; k < 3; k++) events.push(...pressAndWait(state));
    events.push(...play(state, 1.5));
    const outs = signals(events, COMBO_SIGNALS.bladeOut);
    expect([outs.length, signals(events, COMBO_SIGNALS.bladeIn).length]).toEqual([1, 1]);
    expect(outs[0]!.actorId).toBe(state.hero.id);
    expect(outs[0]!.seconds).toBeCloseTo(combo().hits.slashA.windUp, 9);
    const order = ofType(events, 'Signal').map((s) => (s.name === SWING_SIGNALS.swung ? s.kind : s.name));
    expect(order.indexOf(COMBO_SIGNALS.bladeOut)).toBe(order.indexOf('slashA') - 1);
    // The slam is swung with the blade, and the blade folds only once it's over.
    expect(signals(events, SWING_SIGNALS.swung).find((e) => e.kind === 'slam')!.blade).toBe(true);
    expect(order.indexOf(COMBO_SIGNALS.bladeIn)).toBeGreaterThan(order.indexOf(COMBO_SIGNALS.slammed));
    expect(bladeOut(state)).toBe(false);
  });

  it('folds the blade away after a while without attacking, starting again from the punch', () => {
    const { state, settings } = ring([{ x: apart(0.2), y: 0 }]);
    wearing(state, 'plasmaBlade');
    for (let k = 0; k < 3; k++) play(state, 0.35, [PRESS]);
    expect(bladeOut(state)).toBe(true);
    expect(signals(play(state, settings.resetAfter + 0.1), COMBO_SIGNALS.bladeIn)).toHaveLength(1);
    expect(bladeOut(state)).toBe(false);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['punch']);
  });

  it('folds the blade away and goes back to the fists\' combo once the blade is taken off', () => {
    const { state } = ring([{ x: apart(0.2), y: 0 }]);
    wearing(state, 'plasmaBlade');
    for (let k = 0; k < 3; k++) play(state, 0.35, [PRESS]);
    takeAllOff(state);
    expect(signals(play(state, DT), COMBO_SIGNALS.bladeIn)).toHaveLength(1);
    const played: unknown[] = [];
    for (let k = 0; k < 4; k++) played.push(...hits(pressAndWait(state)));
    expect(played).toEqual(['punch', 'hook', 'slam', 'punch']);
  });

  it('slashes wider and further with the blade, catching two machines beside U-7 the punch misses', () => {
    const side = (70 * Math.PI) / 180;
    const offsets = [
      { x: apart(0.2), y: 0 },
      { x: Math.cos(side) * apart(0.6), y: Math.sin(side) * apart(0.6) },
      { x: Math.cos(-side) * apart(0.6), y: -Math.sin(side) * apart(0.6) },
    ];
    const { state, dummies: [, left, right] } = ring(offsets);
    wearing(state, 'plasmaBlade');
    const fists = [...play(state, 0.35, [PRESS]), ...play(state, 0.35, [PRESS])];
    expect([damage(fists, left!), damage(fists, right!)]).toEqual([[], []]);
    const slashed = play(state, 0.35, [PRESS]);
    expect(hits(slashed)).toEqual(['slashA']);
    expect([damage(slashed, left!), damage(slashed, right!)]).toEqual([[10], [10]]);
  });

  it('reaches further by its blade reach, which the blade\'s signal carries for the look', () => {
    const settings = { ...combo(), bladeReach: 1.5 };
    const { state, dummies: [machine] } = ring([{ x: apart(1.1), y: 0 }], settings);
    wearing(state, 'plasmaBlade');
    play(state, DT);
    unrecalled(state).combo.step = stepOf('slashA', COMBO_HITS);
    // 1.1 tiles off: out of the blade's own reach of 0.8, within 1.5 times it, so it slashes where it stands.
    const x = state.hero.x;
    const slashed = play(state, 0.35, [PRESS]);
    expect(state.hero.x).toBe(x);
    expect(damage(slashed, machine!)).toEqual([10]);
    expect(signals(slashed, COMBO_SIGNALS.bladeOut)[0]!.scale).toBe(1.5);
  });

  it('cuts harder than the fists by its blade power, the slam with the blade worn among its hits', () => {
    const settings = { ...combo(), bladePower: 2 };
    const { state, dummies: [machine] } = ring([{ x: apart(0.2), y: 0 }], settings);
    machine!.hp = machine!.maxHp = 1000;
    wearing(state, 'plasmaBlade');
    play(state, DT);
    unrecalled(state).combo.step = stepOf('slashA', COMBO_HITS);
    expect(damage(play(state, 0.35, [PRESS]), machine!)).toEqual([20]);
    unrecalled(state).combo.step = stepOf('slam', COMBO_HITS);
    const bladeSlam = damage(play(state, 1.2, [PRESS]), machine!);
    const { state: bare, dummies: [other] } = ring([{ x: apart(0.2), y: 0 }], settings);
    other!.hp = other!.maxHp = 1000;
    play(bare, DT);
    unrecalled(bare).combo.step = stepOf('slam');
    expect(bladeSlam[0]).toBe(2 * damage(play(bare, 1.2, [PRESS]), other!)[0]!);
  });

  it('keeps its place through a dash that cuts a hit short', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.2), y: 0 }]);
    wearing(state, 'plasmaBlade', 'thrusters');
    play(state, 0.35, [PRESS]);
    play(state, DT, [PRESS]);
    const dashing = play(state, 0.3, [dashCommand()]);
    expect(damage(dashing, machine!)).toEqual([]);
    expect(hits(play(state, DT, [PRESS]))).toEqual(['hook']);
  });
});
