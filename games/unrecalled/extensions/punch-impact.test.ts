import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';
import { PunchImpact, type ImpactDrawing, type PunchImpactLook, type Struck } from './punch-impact';

const LOOK: PunchImpactLook = {
  burstSize: 1.6, burstBrightness: 1.5, sparks: 14, arcs: 3, screenKick: 0.1, jolt: 1, machineFlash: 3, fistGlow: 1,
};
/** A machine east of U-7, facing back at it. */
const MACHINE: Struck = { id: 7, facingX: -1, facingY: 0, r: 0.4 };
const BLOW: SimEvent = { type: 'Signal', name: SWING_SIGNALS.landed, x: 5, y: 3, enemyId: MACHINE.id, dirX: 1, dirY: 0 };

/** What a blow's impact drew, by each call's arguments. */
function impactOf(look: PunchImpactLook, events: SimEvent[] = [BLOW], machines: Struck[] = [MACHINE]) {
  const drawn = {
    bursts: [] as number[][], sparks: [] as number[][], arcs: [] as number[][], kicks: [] as number[][], jolts: [] as number[][],
    flashes: [] as number[][],
  };
  const drawing: ImpactDrawing = {
    burst: (...a) => drawn.bursts.push(a),
    sparks: (...a) => drawn.sparks.push(a),
    arcs: (...a) => drawn.arcs.push(a),
    kickView: (...a) => drawn.kicks.push(a),
    jolt: (...a) => drawn.jolts.push(a),
    flash: (...a) => drawn.flashes.push(a),
  };
  new PunchImpact(look, drawing).react(events, machines);
  return drawn;
}

describe('a blow landing', () => {
  it('bursts where it struck, at its size and brightness, and throws its sparks onwards along the blow', () => {
    const { bursts, sparks } = impactOf(LOOK);
    expect(bursts).toHaveLength(1);
    expect(bursts[0]!.slice(0, 2)).toEqual([5, 3]);
    expect(bursts[0]!.slice(3, 5)).toEqual([1.6, 1.5]);
    expect(sparks).toHaveLength(1);
    expect([sparks[0]![0], sparks[0]![1], sparks[0]![3], sparks[0]![4], sparks[0]![5]]).toEqual([5, 3, 1, 0, 14]);
  });

  it('throws as many sparks and arcs as its settings say, and none at 0', () => {
    for (const n of [1, 5, 30]) {
      const { sparks, arcs } = impactOf({ ...LOOK, sparks: n, arcs: n });
      expect(sparks[0]![5]).toBe(n);
      expect(arcs[0]![4]).toBe(n);
    }
    const none = impactOf({ ...LOOK, sparks: 0, arcs: 0, burstSize: 0, screenKick: 0, jolt: 0, machineFlash: 0 });
    expect([none.sparks, none.arcs, none.bursts, none.kicks, none.jolts, none.flashes]).toEqual([[], [], [], [], [], []]);
    expect(impactOf({ ...LOOK, burstBrightness: 0 }).bursts).toEqual([]);
  });

  it('crackles its arcs round the middle of the machine it struck', () => {
    const [arc] = impactOf(LOOK).arcs;
    expect([arc![0], arc![1]]).toEqual([5 + MACHINE.r, 3]);
    expect(arc![3]).toBeGreaterThan(MACHINE.r);
  });

  it('crawls its arcs over the machine in waves, each struck afresh, over about a third of a second', () => {
    const { arcs } = impactOf(LOOK);
    expect(arcs.length).toBeGreaterThan(1);
    const delays = arcs.map((a) => a[6]!);
    expect(delays[0]).toBe(0);
    for (let k = 1; k < delays.length; k++) expect(delays[k]).toBeGreaterThan(delays[k - 1]!);
    const last = arcs[arcs.length - 1]!;
    expect(last[6]! + last[5]!).toBeGreaterThanOrEqual(0.28);
    expect(last[6]! + last[5]!).toBeLessThanOrEqual(0.4);
  });

  it('kicks the view along the blow as far as its setting, once for a blow that lands on several machines', () => {
    const other: Struck = { ...MACHINE, id: 8 };
    const both: SimEvent[] = [BLOW, { ...BLOW, enemyId: other.id, dirX: 0, dirY: 1 }];
    for (const tiles of [0.05, 0.1, 0.3]) {
      const { kicks } = impactOf({ ...LOOK, screenKick: tiles }, both, [MACHINE, other]);
      expect(kicks).toHaveLength(1);
      expect(kicks[0]!.slice(0, 3)).toEqual([1, 0, tiles]);
    }
  });

  it('jolts the machine along the blow and tilts it away, both in step with its setting', () => {
    const [one] = impactOf({ ...LOOK, jolt: 1 }).jolts;
    const [two] = impactOf({ ...LOOK, jolt: 2 }).jolts;
    expect(one!.slice(0, 3)).toEqual([MACHINE.id, 1, 0]);
    expect(one![3]).toBeGreaterThan(0);
    expect(two![3]).toBeCloseTo(2 * one![3]!, 9);
    // Facing U-7, it rocks back; struck from behind, forward.
    expect(one![4]).toBeLessThan(0);
    expect(two![4]).toBeCloseTo(2 * one![4]!, 9);
    const [fromBehind] = impactOf(LOOK, [BLOW], [{ ...MACHINE, facingX: 1 }]).jolts;
    expect(fromBehind![4]).toBeCloseTo(-one![4]!, 9);
  });

  it('flashes the machine it struck as bright as its setting, for a moment', () => {
    for (const glow of [1, 3, 6]) {
      const { flashes } = impactOf({ ...LOOK, machineFlash: glow });
      expect(flashes).toHaveLength(1);
      expect(flashes[0]!.slice(0, 2)).toEqual([MACHINE.id, glow]);
      expect(flashes[0]![2]).toBeLessThanOrEqual(0.1);
    }
  });

  it('draws nothing for a miss, and only the burst, sparks and kick for a machine no longer there', () => {
    const { bursts, sparks, arcs, kicks, jolts, flashes } = impactOf(LOOK, [{ ...BLOW, name: SWING_SIGNALS.missed }]);
    expect([bursts, sparks, arcs, kicks, jolts, flashes]).toEqual([[], [], [], [], [], []]);
    const gone = impactOf(LOOK, [BLOW], []);
    expect([gone.bursts.length, gone.sparks.length, gone.kicks.length, gone.arcs.length, gone.jolts.length, gone.flashes.length])
      .toEqual([1, 1, 1, 0, 0, 0]);
  });
});
