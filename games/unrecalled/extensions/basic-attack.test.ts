import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../engine/core/math';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, TEST_HERO, withBehaviours } from '../rules/testing';
import { unrecalledStep } from '../step';
import { BASIC, BASIC_ATTACK, swingUnderWay, SWING_SIGNALS, type BasicAttackSettings } from './basic-attack';
import { DASH, DASH_MOVE, dashCommand, type DashSettings } from './dash';
import { newUnrecalledData } from './unrecalled-state';

const SETTINGS: BasicAttackSettings = {
  swingSeconds: 0.45, windUp: 0, rooted: 0.15, reach: 1.2, arc: 120, aim: { cone: 120, range: 2.5 },
  power: 1, knockback: 0.1, hold: 0.3, charge: 2, stepIn: 0, recoil: 0,
};
const DASH_SETTINGS: DashSettings = { distance: 3, speed: 15, unharmed: 0.25, cooldown: 0.6 };
const PRESS: Command = { type: 'attackNearest' };

const HERO_X = 8.5;
const HERO_Y = 8.5;
/** From U-7's middle to a test machine's when their edges are `gap` apart: U-7's radius and the machine's. */
const apart = (gap: number) => gap + TEST_HERO.radius + 0.3;

/**
 * U-7 bare-handed with the basic attack (`settings`), facing east in an open room, its damage always 10 and never
 * critical, with dummies (which never fight back) at these offsets.
 */
function ring(offsets: Vec2[], settings = SETTINGS): { state: GameState; dummies: Enemy[] } {
  const state = withBehaviours(
    arena(OPEN_ROOM, { x: HERO_X, y: HERO_Y }, [], 1, {
      ...TEST_HERO,
      damage: [10, 10],
      melee: { ...TEST_HERO.melee, critChance: 0, attack: { [BASIC_ATTACK]: settings } },
      moves: { dash: DASH_SETTINGS },
    }),
    { weaponAttacks: { [BASIC_ATTACK]: BASIC }, heroMoves: { dash: DASH } },
  );
  state.game = newUnrecalledData();
  const dummies = offsets.map((o) => makeEnemy(state, 'dummy', HERO_X + o.x, HERO_Y + o.y, 1));
  currentLevel(state).enemies.push(...dummies);
  return { state, dummies };
}

/**
 * U-7 as in `ring`, with a machine, or a boss, half a tile east of it that comes for it and keeps walking up close,
 * already chasing.
 */
function withWalker(boss: boolean, settings = SETTINGS): { state: GameState; machine: Enemy } {
  const { state } = ring([], settings);
  state.rules.enemies.walker = { ...state.rules.enemies.brute!, range: 0, boss };
  const machine = makeEnemy(state, 'walker', HERO_X + apart(0.5), HERO_Y, 1);
  machine.mode = 'chase';
  currentLevel(state).enemies.push(machine);
  return { state, machine };
}

/**
 * Plays U-7's own step for a while, steering it `steer` throughout, sending `commands` on the first step, or on every
 * step when `held`, as holding the attack button does.
 */
function play(state: GameState, seconds: number, commands: Command[] = [], steer: Vec2 | null = null, held = false): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    events.push(...unrecalledStep(state, { commands: i === 0 || held ? [...commands] : [], held: null, steer }, DT));
  }
  return events;
}

const swings = (events: SimEvent[]) => ofType(events, 'Signal').filter((s) => s.name === SWING_SIGNALS.swung);
const damage = (events: SimEvent[], e: Enemy) => ofType(events, 'EnemyDamaged').filter((d) => d.enemyId === e.id).map((d) => d.amount);

describe('the basic attack', () => {
  it('swings and lands the moment attack is pressed, knocking the machine back a little and reporting the blow', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.5), y: 0 }]);
    const x = machine!.x;
    const events = play(state, DT, [PRESS]);
    expect(swings(events)).toHaveLength(1);
    expect(damage(events, machine!)).toEqual([10]);
    expect(ofType(events, 'Signal').map((s) => s.name)).toContain(SWING_SIGNALS.landed);
    play(state, 0.3);
    expect(machine!.x - x).toBeGreaterThan(0);
    expect(machine!.x - x).toBeLessThan(0.3);
  });

  it('reports each blow at the point it struck, on the machine facing U-7, with the way it went', () => {
    const { state, dummies: [ahead, below] } = ring([{ x: apart(0.4), y: 0 }, { x: 0.3, y: apart(0.4) }], { ...SETTINGS, arc: 360 });
    // Where they stood as the blow struck, before it knocked them back.
    const stood = [ahead!, below!].map((m) => ({ x: m.x, y: m.y, r: m.r }));
    const landed = ofType(play(state, DT, [PRESS]), 'Signal').filter((s) => s.name === SWING_SIGNALS.landed);
    expect(landed.map((s) => s.enemyId)).toEqual([ahead!.id, below!.id]);
    for (const [blow, machine] of [[landed[0]!, stood[0]!], [landed[1]!, stood[1]!]] as const) {
      const d = Math.hypot(machine.x - HERO_X, machine.y - HERO_Y);
      expect(blow.dirX).toBeCloseTo((machine.x - HERO_X) / d, 9);
      expect(blow.dirY).toBeCloseTo((machine.y - HERO_Y) / d, 9);
      expect(Math.hypot(blow.x - machine.x, blow.y - machine.y)).toBeCloseTo(machine.r, 9);
      expect(Math.hypot(blow.x - HERO_X, blow.y - HERO_Y)).toBeCloseTo(d - machine.r, 9);
    }
  });

  it('reports a swing that hits nothing as a miss, and one that lands as no miss', () => {
    const names = (offsets: Vec2[]) => ofType(play(ring(offsets).state, DT, [PRESS]), 'Signal').map((s) => s.name);
    expect(names([])).toEqual([SWING_SIGNALS.swung, SWING_SIGNALS.missed]);
    expect(names([{ x: apart(0.4), y: 0 }])).toEqual([SWING_SIGNALS.swung, SWING_SIGNALS.landed]);
  });

  it('tells the look as U-7 starts winding up, and for how long', () => {
    const { state } = ring([{ x: apart(0.5), y: 0 }], { ...SETTINGS, windUp: 0.18 });
    const [swing] = swings(play(state, DT, [PRESS]));
    expect([swing?.actorId, swing?.seconds]).toEqual([state.hero.id, 0.18]);
  });

  it('lands its blow at the end of its wind-up, not before', () => {
    const windUp = 0.18;
    const { state, dummies: [machine] } = ring([{ x: apart(0.2), y: 0 }], { ...SETTINGS, windUp });
    let landedAt = -1;
    for (let i = 0; i < Math.round(0.4 / DT); i++) {
      const events = unrecalledStep(state, { commands: i === 0 ? [PRESS] : [], held: null, steer: null }, DT);
      if (landedAt < 0 && damage(events, machine!).length > 0) landedAt = i * DT;
    }
    expect(landedAt).toBeGreaterThanOrEqual(windUp - 1e-9);
    expect(landedAt).toBeLessThan(windUp + 2 * DT);
  });

  it('swings once every swing time while attack is held, and not faster for pressing more', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.5), y: 0 }]);
    const events = play(state, 2, [PRESS], null, true);
    expect(swings(events)).toHaveLength(Math.floor(2 / SETTINGS.swingSeconds) + 1);
    expect(damage(events, machine!)).toHaveLength(swings(events).length);
  });

  it('hits every machine in the arc ahead, and none behind or out of reach', () => {
    const side = (50 * Math.PI) / 180;
    const { state, dummies: [ahead, beside, behind, far] } = ring([
      { x: apart(0.4), y: 0 },
      { x: Math.cos(side) * apart(0.6), y: Math.sin(side) * apart(0.6) },
      { x: -apart(0.4), y: 0 },
      { x: apart(SETTINGS.reach + 0.5), y: 0.4 },
    ]);
    const events = play(state, 0.1, [PRESS]);
    expect([ahead, beside, behind, far].map((e) => damage(events, e!))).toEqual([[10], [10], [], []]);
  });

  it('turns U-7 at once to the nearest machine in the cone ahead, rather than a nearer one outside it', () => {
    const angle = (45 * Math.PI) / 180;
    const { state, dummies: [ahead] } = ring([
      { x: Math.cos(angle) * apart(1), y: Math.sin(angle) * apart(1) },
      { x: 0, y: -apart(0.6) },
    ]);
    const events = play(state, DT, [PRESS]);
    expect(swings(events)[0]?.enemyId).toBe(ahead!.id);
    expect(Math.atan2(state.hero.facingY, state.hero.facingX)).toBeCloseTo(angle, 1);
  });

  it('aims the way the player steers', () => {
    const { state, dummies: [north] } = ring([{ x: 0, y: -apart(0.6) }]);
    const events = play(state, DT, [PRESS], { x: 0, y: -1 });
    expect(damage(events, north!)).toEqual([10]);
  });

  it('walks into reach of a clicked machine, then swings at it once', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(3), y: 0 }]);
    const events = play(state, 2, [{ type: 'attack', enemyId: machine!.id }]);
    expect(state.hero.x - HERO_X).toBeGreaterThan(1.5);
    expect(swings(events)).toHaveLength(1);
    expect(damage(events, machine!)).toEqual([10]);
    expect(state.hero.targetId).toBe(null);
  });

  it('walks U-7 up close to a machine in the cone ahead but out of reach, and only then winds up and punches it', () => {
    const close = { ...SETTINGS, reach: 0.35, windUp: 0.18 };
    const { state, dummies: [machine] } = ring([{ x: apart(1.8), y: 0.3 }], close);
    const gap = () => Math.hypot(machine!.x - state.hero.x, machine!.y - state.hero.y) - state.hero.r - machine!.r;
    let gapAtWindUp = Infinity;
    const events: SimEvent[] = [];
    for (let i = 0; i < Math.round(1.5 / DT); i++) {
      const step = unrecalledStep(state, { commands: i === 0 ? [PRESS] : [], held: null, steer: null }, DT);
      if (swings(step).length > 0) gapAtWindUp = gap();
      events.push(...step);
    }
    expect(swings(events)).toHaveLength(1);
    expect(gapAtWindUp).toBeLessThanOrEqual(close.reach);
    expect(state.hero.x - HERO_X).toBeGreaterThan(1.2);
    expect(damage(events, machine!)).toEqual([10]);
  });

  it('closes in at U-7\'s walking speed', () => {
    const { state } = ring([{ x: apart(2.2), y: 0 }], { ...SETTINGS, reach: 0.35 });
    play(state, 0.3, [PRESS]);
    expect(state.hero.x - HERO_X).toBeCloseTo(TEST_HERO.speed * 0.3, 0);
  });

  it('keeps closing in and punching while attack is held, as each blow knocks the machine back', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(1), y: 0 }], { ...SETTINGS, reach: 0.35, windUp: 0.18, knockback: 0.6 });
    const events = play(state, 3, [PRESS], null, true);
    expect(swings(events).length).toBeGreaterThanOrEqual(3);
    expect(damage(events, machine!)).toHaveLength(swings(events).length);
    expect(state.hero.x - HERO_X).toBeGreaterThan(1.5);
  });

  it('closes in on a machine the way the player steers while attack is held with the stick', () => {
    const { state, dummies: [north] } = ring([{ x: 0, y: -apart(1.5) }], { ...SETTINGS, reach: 0.35 });
    const events = play(state, 1, [PRESS], { x: 0, y: -1 }, true);
    expect(damage(events, north!).length).toBeGreaterThan(0);
  });

  it('turns U-7 at once to a machine behind it within range, with none ahead, and punches it', () => {
    const { state, dummies: [behind] } = ring([{ x: -apart(1), y: 0 }]);
    const events = play(state, 0.1, [PRESS]);
    expect(swings(events)[0]?.enemyId).toBe(behind!.id);
    expect([state.hero.facingX, state.hero.facingY]).toEqual([-1, 0]);
    expect(damage(events, behind!)).toEqual([10]);
  });

  it('prefers a machine in the cone ahead to a nearer one behind', () => {
    const { state, dummies: [ahead, behind] } = ring([{ x: apart(1), y: 0 }, { x: -apart(0.4), y: 0 }]);
    const events = play(state, DT, [PRESS]);
    expect(swings(events)[0]?.enemyId).toBe(ahead!.id);
    expect(damage(events, behind!)).toEqual([]);
  });

  it('punches the air where U-7 stands with no machine within range any way round it', () => {
    const close = { ...SETTINGS, reach: 0.35 };
    const out = apart(close.aim.range + 0.5);
    const { state, dummies: [far, behind] } = ring([{ x: out, y: 0 }, { x: -out, y: 0 }], close);
    const events = play(state, 1, [PRESS]);
    expect(swings(events)).toHaveLength(1);
    expect(ofType(events, 'Signal').map((s) => s.name)).toContain(SWING_SIGNALS.missed);
    expect([damage(events, far!), damage(events, behind!)]).toEqual([[], []]);
    expect([state.hero.x, state.hero.y]).toEqual([HERO_X, HERO_Y]);
  });

  it('lets the stick cancel closing in', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(2), y: 0 }], { ...SETTINGS, reach: 0.35 });
    play(state, DT, [PRESS]);
    const events = play(state, 1, [], { x: 0, y: 1 });
    expect(swings(events)).toEqual([]);
    expect(damage(events, machine!)).toEqual([]);
    expect(state.hero.targetId).toBe(null);
    expect(state.hero.y - HERO_Y).toBeGreaterThan(2);
  });

  it('stands U-7 still only for the blow, then lets it walk the way it is steered', () => {
    const { state } = ring([]);
    play(state, DT, [PRESS]);
    play(state, SETTINGS.rooted - 2 * DT, [], { x: 0, y: 1 });
    expect(state.hero.y).toBeCloseTo(HERO_Y, 5);
    play(state, 0.2, [], { x: 0, y: 1 });
    expect(state.hero.y - HERO_Y).toBeGreaterThan(0.3);
  });

  it('keeps U-7 standing between swings while attack is held, even as it is steered', () => {
    const { state } = ring([]);
    const events = play(state, 1, [PRESS], { x: 0, y: 1 }, true);
    expect(swings(events)).toHaveLength(3);
    expect(state.hero.y).toBeCloseTo(HERO_Y, 5);
  });

  it('is cancelled by a dash before its blow, and can swing again at once after', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.5), y: 0 }], { ...SETTINGS, windUp: 0.1 });
    play(state, DT, [PRESS]);
    const dashing = play(state, 0.4, [dashCommand()], { x: 0, y: 1 });
    expect(swingUnderWay(state)).toBe(null);
    expect(damage(dashing, machine!)).toEqual([]);
    expect(state.hero.y - HERO_Y).toBeGreaterThan(2);
    expect(state.hero.move?.name ?? null).not.toBe(DASH_MOVE);
    expect(swings(play(state, DT, [PRESS]))).toHaveLength(1);
  });

  it('holds the machine it winds up at only while the swing is under way, so a dash that cancels it frees the machine', () => {
    const { state, machine } = withWalker(false, { ...SETTINGS, windUp: 0.4 });
    const x = machine.x;
    play(state, 0.2, [PRESS]);
    expect(machine.x).toBe(x);
    play(state, DT, [dashCommand()], { x: 0, y: 1 });
    expect(swingUnderWay(state)).toBe(null);
    const dashedAt = { x: machine.x, y: machine.y };
    play(state, 2 * DT);
    expect(Math.hypot(machine.x - dashedAt.x, machine.y - dashedAt.y)).toBeGreaterThan(0);
  });

  it('never holds a boss, as it winds up or as its blow lands', () => {
    const { state, machine: boss } = withWalker(true, { ...SETTINGS, windUp: 0.1 });
    const x = boss.x;
    play(state, DT, [PRESS]);
    expect(boss.x).toBeLessThan(x);
    const blow = play(state, 0.1 + 2 * DT);
    expect(damage(blow, boss)).toEqual([10]);
    expect(boss.rootedFor).toBe(0);
  });

  it('steps U-7 forward into the blow by its step-in over the wind-up, the same every time', () => {
    const settings = { ...SETTINGS, windUp: 0.24, stepIn: 0.15 };
    const at = () => {
      const { state } = ring([{ x: apart(0.3), y: 0 }], settings);
      const halfway = play(state, 0.12, [PRESS]);
      const mid = state.hero.x;
      const landed = play(state, 0.12 + 2 * DT);
      return { mid, x: state.hero.x, y: state.hero.y, landed: halfway.concat(landed) };
    };
    const first = at();
    expect(first.mid - HERO_X).toBeGreaterThan(0.03);
    expect(first.mid - HERO_X).toBeLessThan(0.12);
    expect(first.x - HERO_X).toBeCloseTo(0.15, 9);
    expect(first.y).toBeCloseTo(HERO_Y, 9);
    expect(ofType(first.landed, 'Signal').map((s) => s.name)).toContain(SWING_SIGNALS.landed);
    const again = at();
    expect([again.mid, again.x]).toEqual([first.mid, first.x]);
  });

  it('throws U-7 back by its recoil after a blow that lands, and not after a miss', () => {
    const settings = { ...SETTINGS, windUp: 0.24, stepIn: 0.15, recoil: 0.15 };
    const { state } = ring([{ x: apart(0.3), y: 0 }], settings);
    play(state, 0.24 + settings.rooted + 2 * DT, [PRESS]);
    expect(state.hero.x).toBeCloseTo(HERO_X, 9);
    const missed = ring([], settings).state;
    play(missed, 0.24 + settings.rooted + 2 * DT, [PRESS]);
    expect(missed.hero.x - HERO_X).toBeCloseTo(0.15, 9);
  });

  it('faces the way U-7 walks at once', () => {
    const { state } = ring([]);
    play(state, 2 * DT, [], { x: 0, y: -1 });
    expect(state.hero.facingX).toBeCloseTo(0, 5);
    expect(state.hero.facingY).toBeCloseTo(-1, 5);
  });
});
