import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../rules/state';
import { HIT_LOOKS } from '../art/combo-look';
import { SWING_SIGNALS } from './basic-attack';
import type { HitLook, HitLooks } from './hit-looks';
import { JOLT, PunchImpact, type ImpactDrawing, type PunchImpactLook, type Struck } from './punch-impact';

const LOOK: PunchImpactLook = {
  domeSize: 1.3, domeBrightness: 1.5, strikes: 4, sparks: 14, arcs: 3, dust: 1, screenKick: 0.1, screenShake: 0.3, jolt: 1,
  machineFlash: 3,
};
/** A hit that looks just as the base look of a blow says, flinching the machine. */
const PLAIN: HitLook = {
  domeSize: 1, domeBrightness: 1, kick: 1, shake: 1, sparks: 1, arcs: 1, flash: 1, chargeGlow: 1, chargeBrightness: 1,
  whiteness: 1, reaction: 'flinch', reactionStrength: 1, reactionSeconds: JOLT.seconds,
};
const PLAIN_HITS: HitLooks = { punch: PLAIN, hook: PLAIN, slam: PLAIN };
/** A machine east of U-7, facing back at it. */
const MACHINE: Struck = { id: 7, facingX: -1, facingY: 0, r: 0.4 };
const BLOW: SimEvent = { type: 'Signal', name: SWING_SIGNALS.landed, x: 5, y: 3, enemyId: MACHINE.id, dirX: 1, dirY: 0 };

/** What a blow's impact drew, by each call's arguments. */
function impactOf(look: PunchImpactLook, events: SimEvent[] = [BLOW], machines: Struck[] = [MACHINE], hits = PLAIN_HITS) {
  const drawn = {
    domes: [] as number[][], strikes: [] as number[][], sparks: [] as number[][], arcs: [] as number[][],
    dust: [] as number[][], kicks: [] as number[][], shakes: [] as number[][], jolts: [] as number[][], flashes: [] as number[][],
    turns: [] as number[][],
  };
  const drawing: ImpactDrawing = {
    dome: (...a) => drawn.domes.push(a),
    strike: (...a) => drawn.strikes.push(a),
    sparks: (...a) => drawn.sparks.push(a),
    arcs: (...a) => drawn.arcs.push(a),
    dust: (...a) => drawn.dust.push(a),
    kickView: (...a) => drawn.kicks.push(a),
    shakeView: (...a) => drawn.shakes.push(a),
    jolt: (...a) => drawn.jolts.push(a),
    flash: (...a) => drawn.flashes.push(a),
    turn: (...a) => drawn.turns.push(a),
  };
  new PunchImpact(look, hits, drawing).react(events, machines);
  return drawn;
}

describe('a blow landing', () => {
  it('lands small and dull from a spent jab: no dome, bolts or arcs, and a quarter of its sparks, kick, shake, jolt and flash', () => {
    const full = impactOf(LOOK);
    const dull = impactOf(LOOK, [{ ...BLOW, spent: true } as SimEvent]);
    expect([dull.domes, dull.strikes, dull.arcs]).toEqual([[], [], []]);
    expect(dull.sparks[0]![5]).toBe(Math.round(LOOK.sparks / 4));
    expect(dull.kicks[0]![2]).toBeCloseTo(full.kicks[0]![2]! / 4, 5);
    expect(dull.shakes[0]![0]).toBeCloseTo(full.shakes[0]![0]! / 4, 5);
    expect(dull.jolts[0]![3]).toBeCloseTo(full.jolts[0]![3]! / 4, 5);
    expect(dull.flashes[0]![1]).toBeCloseTo(full.flashes[0]![1]! / 4, 5);
  });

  it('raises a small, quick dome of energy from the machine\'s middle, at its size and brightness, and throws its sparks onwards from where it struck', () => {
    const { domes, sparks } = impactOf(LOOK);
    expect(domes).toHaveLength(1);
    expect(domes[0]!.slice(0, 4)).toEqual([5 + MACHINE.r, 3, 1.3, 1.5]);
    expect(domes[0]![4]).toBeLessThanOrEqual(0.3);
    expect(sparks).toHaveLength(1);
    expect([sparks[0]![0], sparks[0]![1], sparks[0]![3], sparks[0]![4], sparks[0]![5]]).toEqual([5, 3, 1, 0, 14]);
  });

  it('throws as many sparks and arcs, and flashes the machine it struck as bright, as its settings say, and none at 0', () => {
    for (const n of [1, 5, 30]) {
      const { sparks, arcs, flashes } = impactOf({ ...LOOK, sparks: n, arcs: n, machineFlash: n });
      expect(sparks[0]![5]).toBe(n);
      expect(arcs[0]![4]).toBe(n);
      expect(flashes).toHaveLength(1);
      expect(flashes[0]!.slice(0, 2)).toEqual([MACHINE.id, n]);
    }
    const none = impactOf({
      ...LOOK, sparks: 0, arcs: 0, strikes: 0, domeSize: 0, dust: 0, screenKick: 0, screenShake: 0, jolt: 0, machineFlash: 0,
    });
    expect(Object.values(none).every((calls) => calls.length === 0)).toBe(true);
    expect(impactOf({ ...LOOK, domeBrightness: 0 }).domes).toEqual([]);
  });

  it('strikes branching bolts from the dome\'s middle onto the machine, inside the dome, as many as its setting, one after another', () => {
    for (const n of [1, 4, 9]) {
      const { strikes } = impactOf({ ...LOOK, strikes: n });
      expect(strikes).toHaveLength(n);
      for (const [x, y, , radius, toX, toY] of strikes) expect([x, y, radius, toX, toY]).toEqual([5, 3, LOOK.domeSize / 2, 5 + MACHINE.r, 3]);
      const delays = strikes.map((s) => s[6]!);
      expect(delays[0]).toBe(0);
      for (let k = 1; k < n; k++) expect(delays[k]).toBeGreaterThan(delays[k - 1]!);
      expect(delays[n - 1]).toBeLessThan(0.3);
    }
  });

  it('kicks dust up round the machine\'s feet, wider than it, as thick as its setting', () => {
    const [dust] = impactOf({ ...LOOK, dust: 1.5 }).dust;
    expect(dust!.slice(0, 2)).toEqual([5 + MACHINE.r, 3]);
    expect(dust![2]).toBeGreaterThan(2 * MACHINE.r);
    expect(dust![3]).toBe(1.5);
  });

  it('crawls its arcs round the middle of the machine it struck in waves, each struck afresh', () => {
    const { arcs } = impactOf(LOOK);
    expect(arcs.length).toBeGreaterThan(1);
    for (const arc of arcs) {
      expect([arc[0], arc[1]]).toEqual([5 + MACHINE.r, 3]);
      expect(arc[3]).toBeGreaterThan(MACHINE.r);
    }
    const delays = arcs.map((a) => a[6]!);
    expect(delays[0]).toBe(0);
    for (let k = 1; k < delays.length; k++) expect(delays[k]).toBeGreaterThan(delays[k - 1]!);
  });

  it('kicks the view along the blow and shakes it as hard as their settings, once for a blow that lands on several machines', () => {
    const other: Struck = { ...MACHINE, id: 8 };
    const both: SimEvent[] = [BLOW, { ...BLOW, enemyId: other.id, dirX: 0, dirY: 1 }];
    for (const tiles of [0.05, 0.1, 0.3]) {
      const { kicks, shakes, domes } = impactOf({ ...LOOK, screenKick: tiles, screenShake: tiles * 2 }, both, [MACHINE, other]);
      expect(kicks).toHaveLength(1);
      expect(kicks[0]!.slice(0, 3)).toEqual([1, 0, tiles]);
      expect(shakes).toEqual([[tiles * 2]]);
      expect(domes).toHaveLength(2);
    }
  });

  it('kicks and shakes the view by the largest of the blows landing at once, even after one with none', () => {
    const other: Struck = { ...MACHINE, id: 8 };
    const hits: HitLooks = { ...PLAIN_HITS, hook: { ...PLAIN, kick: 0, shake: 0 }, punch: { ...PLAIN, kick: 2, shake: 3 } };
    const still: SimEvent = { ...BLOW, kind: 'hook' };
    const kicking: SimEvent = { ...BLOW, kind: 'punch', enemyId: other.id, dirX: 0, dirY: 1 };
    const { kicks, shakes } = impactOf(LOOK, [still, kicking], [MACHINE, other], hits);
    expect(kicks).toHaveLength(1);
    expect(kicks[0]!.slice(0, 3)).toEqual([0, 1, LOOK.screenKick * 2]);
    expect(shakes).toEqual([[LOOK.screenShake * 3]]);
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

  it('draws nothing for a miss, and only the dome, sparks, kick and shake for a machine no longer there', () => {
    const missed = impactOf(LOOK, [{ ...BLOW, name: SWING_SIGNALS.missed }]);
    expect(Object.values(missed).every((calls) => calls.length === 0)).toBe(true);
    const gone = impactOf(LOOK, [BLOW], []);
    expect(Object.fromEntries(Object.entries(gone).map(([name, calls]) => [name, calls.length]))).toEqual({
      domes: 1, strikes: 0, sparks: 1, arcs: 0, dust: 0, kicks: 1, shakes: 1, jolts: 0, flashes: 0, turns: 0,
    });
  });
});

describe('each hit of the combo landing', () => {
  const as = (kind: string): SimEvent => ({ ...BLOW, kind });
  const landed = (kind: string, machine = MACHINE) => impactOf(LOOK, [as(kind)], [machine], HIT_LOOKS);

  it('lands bigger hit by hit: the dome, the kick and shake, sparks, arcs and the flash grow from the jab to the hook', () => {
    const jab = landed('punch');
    const hook = landed('hook');
    expect(hook.domes[0]![2]).toBeGreaterThan(jab.domes[0]![2]!);
    expect(hook.domes[0]![3]).toBeGreaterThan(jab.domes[0]![3]!);
    expect(hook.kicks[0]![2]).toBeGreaterThan(jab.kicks[0]![2]!);
    expect(hook.shakes[0]![0]).toBeGreaterThan(jab.shakes[0]![0]!);
    expect(hook.sparks[0]![5]).toBeGreaterThan(jab.sparks[0]![5]!);
    expect(hook.strikes.length).toBeGreaterThan(jab.strikes.length);
    expect(hook.flashes[0]![1]).toBeGreaterThan(jab.flashes[0]![1]!);
  });

  it('leaves the slam\'s dome, dust, kick and shake to the slam, once where it lands, and rocks each machine hardest', () => {
    const slam = landed('slam');
    expect([slam.domes, slam.dust, slam.kicks, slam.shakes]).toEqual([[], [], [], []]);
    expect(slam.strikes.length).toBeGreaterThan(landed('hook').strikes.length);
    expect(slam.flashes[0]![1]).toBeGreaterThan(landed('hook').flashes[0]![1]!);
  });

  it('leaves the blade\'s blows to the blade, the slam brought down with it among them', () => {
    for (const blow of [as('slashA'), as('sweepB'), { ...as('slam'), blade: true }]) {
      const drawn = impactOf(LOOK, [blow], [MACHINE], HIT_LOOKS);
      expect(Object.values(drawn).every((calls) => calls.length === 0)).toBe(true);
    }
  });

  it('makes the jab a small flinch, tilting the machine away for a moment', () => {
    const { jolts, turns } = landed('punch');
    expect(turns).toEqual([]);
    const [id, , , tiles, radians, seconds] = jolts[0]!;
    expect(id).toBe(MACHINE.id);
    expect(tiles).toBeCloseTo(JOLT.tiles * LOOK.jolt * HIT_LOOKS.punch.reactionStrength, 9);
    // Facing U-7, it rocks back.
    expect(radians).toBeLessThan(0);
    expect(seconds).toBe(HIT_LOOKS.punch.reactionSeconds);
  });

  it('turns the machine on the hook, the same way round from in front or behind, harder than the jab pushes it', () => {
    const front = landed('hook');
    const behind = landed('hook', { ...MACHINE, facingX: 1 });
    expect(HIT_LOOKS.hook.reaction).toBe('turn');
    expect(front.turns).toHaveLength(1);
    const [id, radians, seconds] = front.turns[0]!;
    expect(id).toBe(MACHINE.id);
    // Swept from U-7's right to its left: carried round the way that turns its front to its right.
    expect(radians).toBeLessThan(0);
    expect(behind.turns[0]![1]).toBe(radians);
    expect(seconds).toBe(HIT_LOOKS.hook.reactionSeconds);
    expect(front.jolts[0]![3]).toBeGreaterThan(landed('punch').jolts[0]![3]!);
    expect(front.jolts[0]![4]).toBe(0);
  });

  it('staggers each machine the slam lands on: the biggest push and tilt, back or forward all the way, held longest', () => {
    const jab = landed('punch').jolts[0]!;
    const hook = landed('hook').jolts[0]!;
    const slam = landed('slam').jolts[0]!;
    expect(HIT_LOOKS.slam.reaction).toBe('stagger');
    expect(slam[3]).toBeGreaterThan(hook[3]!);
    expect(Math.abs(slam[4]!)).toBeGreaterThan(Math.abs(jab[4]!));
    expect(slam[5]).toBeGreaterThan(jab[5]!);
    // From the side, the jab hardly tilts it; the slam still does, all the way.
    const side = { ...MACHINE, facingX: 0, facingY: 1 };
    expect(Math.abs(landed('punch', side).jolts[0]![4]!)).toBeCloseTo(0, 9);
    expect(Math.abs(landed('slam', side).jolts[0]![4]!)).toBeCloseTo(Math.abs(slam[4]!), 9);
  });
});
