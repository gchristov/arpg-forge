import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../engine/core/math';
import { hurtHero } from '../rules/combat';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, TEST_HERO, withBehaviours } from '../rules/testing';
import { unrecalledStep } from '../step';
import { DASH, DASH_MOVE, dashCommand, type DashSettings } from './dash';
import { FINISHER_LANDED, PUNCH, punchUnderWay, type PunchSettings } from './punches';
import { newUnrecalledData } from './unrecalled-state';

const SETTINGS: PunchSettings = {
  jab: { startup: 0.1, active: 0.1, recovery: 0.1, power: 1, knockback: 0.05, lunge: 0.2 },
  cross: { startup: 0.1, active: 0.1, recovery: 0.2, power: 1.5, knockback: 0.2, lunge: 0.6 },
  finisher: { startup: 0.3, active: 0.1, recovery: 0.3, power: 3, knockback: 1.5, lunge: 0.4, stagger: 0.5 },
  buffer: 0.1,
  resetAfter: 0.5,
  aim: { cone: 110, range: 2 },
  reach: 1.2,
  arc: 140,
  gapCloser: { upTo: 3, lunge: 2.4 },
  charge: 2,
};
const DASH_SETTINGS: DashSettings = { distance: 3, speed: 15, unharmed: 0.25, cooldown: 0.6 };
/** Each punch's whole time, and a step or two more. */
const JAB_SECONDS = 0.3 + 2 * DT;
const CROSS_SECONDS = 0.4 + 2 * DT;
const PRESS: Command = { type: 'attackNearest' };

const HERO_X = 8.5;
const HERO_Y = 8.5;
/** From U-7's middle to a test machine's when their edges are `gap` apart: U-7's radius and the machine's. */
const apart = (gap: number) => gap + TEST_HERO.radius + 0.3;

/**
 * U-7 bare-handed with the punches, facing east in an open room, its damage always 10 and never critical, with
 * dummies (which never fight back) at these offsets.
 */
function ring(offsets: Vec2[]): { state: GameState; dummies: Enemy[] } {
  const state = withBehaviours(
    arena(OPEN_ROOM, { x: HERO_X, y: HERO_Y }, [], 1, {
      ...TEST_HERO,
      damage: [10, 10],
      melee: { ...TEST_HERO.melee, critChance: 0, attack: { punches: SETTINGS } },
      moves: { dash: DASH_SETTINGS },
    }),
    { weaponAttacks: { punches: PUNCH }, heroMoves: { dash: DASH } },
  );
  state.game = newUnrecalledData();
  const level = currentLevel(state);
  const dummies = offsets.map((o) => makeEnemy(state, 'dummy', HERO_X + o.x, HERO_Y + o.y, 1));
  level.enemies.push(...dummies);
  return { state, dummies };
}

/** Plays U-7's own step for a while, steering it `steer` throughout, sending `commands` on the first step. */
function play(state: GameState, seconds: number, commands: Command[] = [], steer: Vec2 | null = null): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    events.push(...unrecalledStep(state, { commands: i === 0 ? commands : [], held: null, steer }, DT));
  }
  return events;
}

const thrown = (events: SimEvent[]) => ofType(events, 'Signal').map((s) => s.name).filter((n) => n !== FINISHER_LANDED);
const damage = (events: SimEvent[], e: Enemy) => ofType(events, 'EnemyDamaged').filter((d) => d.enemyId === e.id).map((d) => d.amount);

describe('the punches', () => {
  it('jab lightly with a short lunge, cross harder stepping well in, and finish hardest, throwing the machine far back and down', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(1), y: 0 }]);
    const steps: Array<{ amount: number[]; lunge: number; knock: number }> = [];
    for (const seconds of [JAB_SECONDS, CROSS_SECONDS, 0.7 + 2 * DT]) {
      const [heroX, machineX] = [state.hero.x, machine!.x];
      const events = play(state, seconds, [PRESS]);
      steps.push({ amount: damage(events, machine!), lunge: state.hero.x - heroX, knock: machine!.x - machineX });
      if (steps.length === 2) expect(machine!.stunnedFor).toBe(0);
    }
    const [jab, cross, finisher] = steps;
    expect([jab!.amount, cross!.amount, finisher!.amount]).toEqual([[10], [15], [30]]);
    expect(jab!.lunge).toBeCloseTo(SETTINGS.jab.lunge, 2);
    expect(cross!.lunge).toBeCloseTo(SETTINGS.cross.lunge, 2);
    expect(jab!.knock).toBeLessThan(0.06);
    expect(cross!.knock).toBeGreaterThan(0.15);
    expect(finisher!.knock).toBeGreaterThan(1.3);
    expect(machine!.stunnedFor).toBeGreaterThan(0);
  });

  it('report the finisher landing, for its hit-stop', () => {
    const { state } = ring([{ x: apart(0.5), y: 0 }]);
    play(state, JAB_SECONDS, [PRESS]);
    play(state, CROSS_SECONDS, [PRESS]);
    expect(ofType(play(state, 0.7, [PRESS]), 'Signal').map((s) => s.name)).toEqual(['finisher', FINISHER_LANDED]);
  });

  it('queue the next punch on a press while one hits or early in its recovery, and not in its wind-up', () => {
    const { state } = ring([{ x: apart(0.5), y: 0 }]);
    play(state, 0.05, [PRESS]);
    expect(thrown(play(state, JAB_SECONDS, [PRESS]))).toEqual([]);
    const inRecovery = ring([{ x: apart(0.5), y: 0 }]).state;
    play(inRecovery, 0.23, [PRESS]);
    expect(thrown(play(inRecovery, 0.2, [PRESS]))).toEqual(['cross']);
    const hitting = ring([{ x: apart(0.5), y: 0 }]).state;
    play(hitting, 0.15, [PRESS]);
    expect(thrown(play(hitting, 0.2, [PRESS]))).toEqual(['cross']);
  });

  it('start again at the jab with no punch soon after the last, or once U-7 is hurt', () => {
    const { state } = ring([{ x: apart(0.5), y: 0 }]);
    play(state, JAB_SECONDS, [PRESS]);
    play(state, SETTINGS.resetAfter - 0.1);
    expect(thrown(play(state, CROSS_SECONDS, [PRESS]))).toEqual(['cross']);
    play(state, SETTINGS.resetAfter + 0.1);
    expect(thrown(play(state, JAB_SECONDS, [PRESS]))).toEqual(['jab']);
    hurtHero(state, 5, []);
    expect(thrown(play(state, JAB_SECONDS, [PRESS]))).toEqual(['jab']);
  });

  it('aim the next punch the way the player steers between punches, at another machine', () => {
    const { state, dummies: [east, north] } = ring([{ x: apart(0.8), y: 0 }, { x: 0, y: -apart(0.8) }]);
    const jab = play(state, 0.15, [PRESS]);
    expect(damage(jab, east!)).toHaveLength(1);
    const cross = play(state, 0.5, [PRESS], { x: 0, y: -1 });
    expect(ofType(cross, 'Signal').find((s) => s.name === 'cross')?.enemyId).toBe(north!.id);
    expect(damage(cross, north!)).toEqual([15]);
    expect(damage(cross, east!)).toEqual([]);
  });

  it('turn U-7 to the nearest machine in the cone ahead, rather than a nearer one outside it', () => {
    const angle = (40 * Math.PI) / 180;
    const { state, dummies: [ahead] } = ring([
      { x: Math.cos(angle) * apart(1.5), y: Math.sin(angle) * apart(1.5) },
      { x: 0, y: -apart(0.6) },
    ]);
    const events = play(state, DT, [PRESS]);
    expect(ofType(events, 'Signal')[0]?.enemyId).toBe(ahead!.id);
    expect(Math.atan2(state.hero.facingY, state.hero.facingX)).toBeCloseTo(Math.atan2(ahead!.y - state.hero.y, ahead!.x - state.hero.x), 1);
  });

  it('close the gap to a machine just out of reach with the jab, though not with the cross', () => {
    const { state, dummies: [machine] } = ring([{ x: apart(2.5), y: 0 }]);
    const jab = play(state, JAB_SECONDS, [PRESS]);
    expect(state.hero.x - HERO_X).toBeGreaterThan(2);
    expect(damage(jab, machine!)).toEqual([10]);
    const far = ring([{ x: apart(2.5), y: 0 }]);
    play(far.state, JAB_SECONDS, [PRESS]);
    far.state.hero.x = HERO_X;
    const cross = play(far.state, CROSS_SECONDS, [PRESS]);
    expect(far.state.hero.x - HERO_X).toBeCloseTo(SETTINGS.cross.lunge, 2);
    expect(damage(cross, far.dummies[0]!)).toEqual([]);
  });

  it('hit every machine in a wide arc ahead, and none behind', () => {
    const side = (60 * Math.PI) / 180;
    const { state, dummies: [ahead, beside, behind] } = ring([
      { x: apart(0.4), y: 0 },
      { x: Math.cos(side) * apart(0.6), y: Math.sin(side) * apart(0.6) },
      { x: -apart(0.4), y: 0 },
    ]);
    const events = play(state, JAB_SECONDS, [PRESS]);
    expect([damage(events, ahead!), damage(events, beside!), damage(events, behind!)]).toEqual([[10], [10], []]);
  });

  it('stand U-7 still but for the lunge while a punch is thrown, whichever way it\'s steered', () => {
    const { state } = ring([]);
    play(state, DT, [PRESS]);
    play(state, 0.25, [], { x: 0, y: 1 });
    expect(state.hero.y).toBeCloseTo(HERO_Y, 5);
    expect(state.hero.x - HERO_X).toBeCloseTo(SETTINGS.jab.lunge, 2);
  });

  it('dash at once from a punch\'s recovery, and as soon as one stops hitting', () => {
    const { state } = ring([{ x: apart(0.5), y: 0 }]);
    play(state, 0.25, [PRESS]);
    play(state, DT, [dashCommand()]);
    expect([state.hero.move?.name, punchUnderWay(state)]).toEqual([DASH_MOVE, null]);
    const hitting = ring([{ x: apart(0.5), y: 0 }]).state;
    play(hitting, 0.12, [PRESS]);
    play(hitting, DT, [dashCommand()]);
    expect([hitting.hero.move, punchUnderWay(hitting)?.name]).toEqual([null, 'jab']);
    play(hitting, 0.1);
    expect([hitting.hero.move?.name, punchUnderWay(hitting)]).toEqual([DASH_MOVE, null]);
  });
});
