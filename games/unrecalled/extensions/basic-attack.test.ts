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
  swingSeconds: 0.45, startup: 0, rooted: 0.15, reach: 1.2, arc: 120, aim: { cone: 120, range: 2.5 },
  power: 1, knockback: 0.1, hitStop: 0.04, charge: 2,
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

  it('strikes after its startup when it has one', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(0.5), y: 0 }], { ...SETTINGS, startup: 0.05 });
    expect(damage(play(state, 0.03, [PRESS]), machine!)).toEqual([]);
    expect(damage(play(state, 0.05), machine!)).toEqual([10]);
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
      { x: Math.cos(angle) * apart(1.5), y: Math.sin(angle) * apart(1.5) },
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
    const { state, dummies: [machine] } = ring([{ x: apart(0.5), y: 0 }], { ...SETTINGS, startup: 0.1 });
    play(state, DT, [PRESS]);
    const dashing = play(state, 0.4, [dashCommand()], { x: 0, y: 1 });
    expect(swingUnderWay(state)).toBe(null);
    expect(damage(dashing, machine!)).toEqual([]);
    expect(state.hero.y - HERO_Y).toBeGreaterThan(2);
    expect(state.hero.move?.name ?? null).not.toBe(DASH_MOVE);
    expect(swings(play(state, DT, [PRESS]))).toHaveLength(1);
  });

  it('faces the way U-7 walks at once', () => {
    const { state } = ring([]);
    play(state, 2 * DT, [], { x: 0, y: -1 });
    expect(state.hero.facingX).toBeCloseTo(0, 5);
    expect(state.hero.facingY).toBeCloseTo(-1, 5);
  });
});
