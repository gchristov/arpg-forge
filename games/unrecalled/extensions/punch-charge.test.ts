import { describe, expect, it } from 'vitest';
import { createRng, next } from '../../../engine/core/rng';
import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';
import { COMBO_SIGNALS } from './combo';
import type { Point } from './forked-lightning';
import { chargeArcLength, chargeArcs, chargeFlicker, flickerBounds, PunchCharge, type PunchChargeLook } from './punch-charge';
import type { Fist } from './punch-wind-up';

const HERO = 1;
const LOOK: PunchChargeLook = { fistGlow: 1, arcs: 6, arcLength: 0.35, flicker: 0.6, windUpSparks: 8, discharge: 1 };
const FIST: Point = { x: 2, y: 3, h: 0.7 };
const AT_FIST = () => FIST;
const ELBOW: Point = { x: 1.8, y: 3, h: 0.8 };
const swung: SimEvent = { type: 'Signal', name: SWING_SIGNALS.swung, x: 2, y: 3, actorId: HERO, seconds: 0.2 };
const landed: SimEvent = { type: 'Signal', name: SWING_SIGNALS.landed, x: 2.4, y: 3, enemyId: 7, dirX: 1, dirY: 0 };
const missed: SimEvent = { type: 'Signal', name: SWING_SIGNALS.missed, x: 2, y: 3 };

/** A charge drawing what it draws into lists, with the look's random numbers from a fixed seed. */
function charging(look: PunchChargeLook = LOOK) {
  const drawn = { arcs: 0, sparks: 0, bolts: [] as { from: Point; to: Point; brightness: number }[], fizzles: 0 };
  const rng = createRng(3);
  const charge = new PunchCharge(HERO, look, {
    arc: () => drawn.arcs++,
    sparks: (_, count) => (drawn.sparks += count),
    bolt: (from, to, brightness) => drawn.bolts.push({ from: { ...from }, to: { ...to }, brightness }),
    fizzled: () => drawn.fizzles++,
  }, () => next(rng));
  return { charge, drawn };
}

/** Winds a charge up over `seconds` at 60 frames a second, to full charge at the end. */
function windUp(charge: PunchCharge, seconds = 0.2): void {
  charge.react([swung], AT_FIST);
  const frames = Math.round(seconds * 60);
  for (let f = 1; f <= frames; f++) charge.crackle(1 / 60, f / frames, FIST, ELBOW);
}

describe('a fist charging', () => {
  it('crackles with more and longer arcs as it charges, from a few to the look\'s count at full charge', () => {
    let before = 0;
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const count = chargeArcs(k, 10);
      expect(count).toBeGreaterThanOrEqual(before);
      before = count;
    }
    expect(chargeArcs(0, 10)).toBeGreaterThan(0);
    expect(chargeArcs(0, 10)).toBeLessThanOrEqual(3);
    expect(chargeArcs(1, 10)).toBe(10);
    expect(chargeArcs(1, 6)).toBe(6);
    expect(chargeArcLength(0, 0.35)).toBeLessThan(chargeArcLength(1, 0.35));
    expect(chargeArcLength(1, 0.35)).toBeCloseTo(0.35, 9);
  });

  it('crackles with no arcs at all with the slider at 0', () => {
    for (const k of [0, 0.5, 1]) expect(chargeArcs(k, 0)).toBe(0);
    const { charge, drawn } = charging({ ...LOOK, arcs: 0 });
    windUp(charge);
    expect(drawn.arcs).toBe(0);
  });

  it('lays fresh arcs every few frames while it charges', () => {
    const { charge, drawn } = charging();
    windUp(charge);
    // About one lay every 3 frames over 12 frames, each of 1 to 6 arcs.
    expect(drawn.arcs).toBeGreaterThan(8);
  });

  it('flickers its glow unsteadily, always within its bounds, and holds steady at a flicker of 0', () => {
    for (const flicker of [0, 0.3, 0.6, 1]) {
      const [low, high] = flickerBounds(flicker);
      for (let roll = 0; roll <= 1; roll += 0.01) {
        const value = chargeFlicker(flicker, roll);
        expect(value).toBeGreaterThanOrEqual(low - 1e-9);
        expect(value).toBeLessThanOrEqual(high + 1e-9);
      }
    }
    expect(flickerBounds(1)[0]).toBeGreaterThan(0);
    expect(chargeFlicker(0, 0.1)).toBe(1);
    expect(chargeFlicker(0, 0.9)).toBe(1);
    const { charge } = charging();
    const seen = new Set<number>();
    for (let f = 0; f < 60; f++) seen.add(charge.flicker(1 / 60));
    expect(seen.size).toBeGreaterThan(5);
  });

  it('spits about the look\'s count of sparks over a wind-up, most of them towards the blow', () => {
    const { charge, drawn } = charging({ ...LOOK, windUpSparks: 20 });
    charge.react([swung], AT_FIST);
    for (let f = 1; f <= 6; f++) charge.crackle(1 / 60, f / 12, FIST, ELBOW);
    const firstHalf = drawn.sparks;
    for (let f = 7; f <= 12; f++) charge.crackle(1 / 60, f / 12, FIST, ELBOW);
    expect(drawn.sparks).toBe(20);
    expect(firstHalf).toBeLessThan(drawn.sparks - firstHalf);
  });

  it('discharges into the machine as the blow lands, from the fist to inside the point struck', () => {
    const { charge, drawn } = charging();
    windUp(charge);
    charge.react([landed], AT_FIST);
    expect(drawn.bolts).toHaveLength(1);
    const [bolt] = drawn.bolts;
    expect(bolt!.from).toEqual(FIST);
    expect(bolt!.to.x).toBeGreaterThan(landed.x);
    expect(bolt!.brightness).toBe(1);
    expect(drawn.fizzles).toBe(0);
  });

  it('fizzles out with sparks and a crackle, and no discharge, on a miss or a swing cut short', () => {
    for (const end of [(c: PunchCharge) => c.react([missed], AT_FIST), (c: PunchCharge) => c.cancel(FIST)]) {
      const { charge, drawn } = charging();
      windUp(charge);
      const sparks = drawn.sparks;
      end(charge);
      expect(drawn.bolts).toEqual([]);
      expect(drawn.fizzles).toBe(1);
      expect(drawn.sparks).toBeGreaterThan(sparks);
      // Once only, and nothing more once it's out.
      end(charge);
      charge.react([landed], AT_FIST);
      expect([drawn.fizzles, drawn.bolts.length]).toEqual([1, 0]);
    }
  });

  it('sends no bolt with the discharge at 0, and none for a blow without a wind-up', () => {
    const off = charging({ ...LOOK, discharge: 0 });
    windUp(off.charge);
    off.charge.react([landed], AT_FIST);
    expect(off.drawn.bolts).toEqual([]);
    const unwound = charging();
    unwound.charge.react([{ ...swung, seconds: 0 }, landed], AT_FIST);
    expect(unwound.drawn.bolts).toEqual([]);
  });
});

describe('the fists that charge', () => {
  it('charges the hook as it does the punch, and discharges it into the machine', () => {
    const { charge, drawn } = charging();
    charge.react([{ ...swung, kind: 'hook' }], AT_FIST);
    for (let f = 1; f <= 12; f++) charge.crackle(1 / 60, f / 12, FIST, ELBOW);
    expect(drawn.arcs).toBeGreaterThan(0);
    charge.react([{ ...landed, kind: 'hook' }], AT_FIST);
    expect(drawn.bolts).toHaveLength(1);
  });

  it('charges the slam, and drives it into the ground where it comes down, not into each machine it lands on', () => {
    const { charge, drawn } = charging();
    charge.react([{ ...swung, kind: 'slam' }], AT_FIST);
    for (let f = 1; f <= 12; f++) charge.crackle(1 / 60, f / 12, FIST, ELBOW);
    expect(drawn.arcs).toBeGreaterThan(0);
    const slammed: SimEvent = { type: 'Signal', name: COMBO_SIGNALS.slammed, x: 3, y: 4, dirX: 1, dirY: 0, radius: 1.9, kind: 'slam' };
    charge.react([slammed, { ...landed, kind: 'slam' }, { ...landed, kind: 'slam', enemyId: 8 }], AT_FIST);
    expect(drawn.bolts).toHaveLength(1);
    const [bolt] = drawn.bolts;
    expect([bolt!.from, bolt!.to.x, bolt!.to.y]).toEqual([FIST, 3, 4]);
    expect(bolt!.to.h).toBeLessThan(0.1);
    expect(drawn.fizzles).toBe(0);
  });
});

describe('the fist a charge leaves from', () => {
  /** A charge whose fists are found at a point of their own, with where its sparks and bolts come from. */
  function byHand() {
    const at: Record<string, Point> = { hand_l: { x: -1, y: 0, h: 0.7 }, hand_r: { x: 1, y: 0, h: 0.7 } };
    const from = { sparks: [] as Point[], bolts: [] as Point[] };
    const rng = createRng(3);
    const charge = new PunchCharge(HERO, LOOK, {
      arc: () => {},
      sparks: (point) => from.sparks.push({ ...point }),
      bolt: (point) => from.bolts.push({ ...point }),
      fizzled: () => {},
    }, () => next(rng));
    const locate = (fist: Fist) => at[fist.hand] ?? null;
    return { charge, from, locate, at };
  }

  it('fizzles from the hook\'s right fist when the hook swings and misses in the frame after the punch', () => {
    const { charge, from, locate, at } = byHand();
    charge.react([{ ...swung, kind: 'punch' }, { ...landed, kind: 'punch' }], locate);
    charge.react([{ ...swung, kind: 'hook' }, { ...missed, kind: 'hook' }], locate);
    expect(from.sparks.length).toBeGreaterThan(0);
    for (const point of from.sparks) expect(point).toEqual(at.hand_r);
  });

  it('discharges the punch from the left fist, into each machine, and keeps the hook charged when it swings in the same frame', () => {
    const { charge, from, locate, at } = byHand();
    charge.react([{ ...swung, kind: 'punch' }], locate);
    charge.react([{ ...landed, kind: 'punch' }, { ...landed, kind: 'punch', enemyId: 8 }, { ...swung, kind: 'hook' }], locate);
    expect(from.bolts).toEqual([at.hand_l, at.hand_l]);
    charge.react([{ ...landed, kind: 'hook' }], locate);
    expect(from.bolts).toEqual([at.hand_l, at.hand_l, at.hand_r]);
  });

  it('discharges the slam from the right fist, the one its clip brings down', () => {
    const { charge, from, locate, at } = byHand();
    charge.react([{ ...swung, kind: 'slam' }], locate);
    charge.react([{ type: 'Signal', name: COMBO_SIGNALS.slammed, x: 3, y: 0, kind: 'slam' }], locate);
    expect(from.bolts).toEqual([at.hand_r]);
  });
});
