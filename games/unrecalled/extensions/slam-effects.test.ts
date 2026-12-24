import { describe, expect, it } from 'vitest';
import { HIT_LOOKS, SLAM } from '../art/combo-look';
import { PUNCH_IMPACT } from '../art/look';
import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS } from './combo';
import { SlamLanding, type SlamDrawing, type SlamLook } from './slam-effects';

const SLAMMED: SimEvent = {
  type: 'Signal', name: COMBO_SIGNALS.slammed, x: 6, y: 4, dirX: 0, dirY: 1, radius: 1.9, kind: 'slam', scale: 1,
};

/** What the slam drew, by each call's arguments. */
function slamOf(look: SlamLook = SLAM, events: SimEvent[] = [SLAMMED]) {
  const drawn: Record<keyof SlamDrawing, number[][]> = {
    dome: [], light: [], bolts: [], dust: [], cracks: [], kickView: [], shakeView: [], pushIn: [],
  };
  const drawing = Object.fromEntries(
    Object.keys(drawn).map((name) => [name, (...a: number[]) => drawn[name as keyof SlamDrawing].push(a)]),
  ) as unknown as SlamDrawing;
  new SlamLanding(look, PUNCH_IMPACT, HIT_LOOKS.slam, drawing).react(events);
  return drawn;
}

describe('the slam landing', () => {
  it('cracks the floor where it lands, as wide as its look says of the area it hits, lying about three seconds', () => {
    const { cracks } = slamOf();
    expect(cracks).toHaveLength(1);
    const [x, y, size, seconds] = cracks[0]!;
    expect([x, y]).toEqual([6, 4]);
    expect(size).toBeCloseTo(1.9 * 2 * SLAM.cracks, 9);
    expect(seconds).toBe(3);
  });

  it('kicks up a ring of dust where it lands', () => {
    const { dust } = slamOf();
    expect(dust).toHaveLength(1);
    expect(dust[0]!.slice(0, 3)).toEqual([6, 4, SLAM.dust]);
  });

  it('pushes the view in a little for an instant as it lands, stronger with the finisher\'s power', () => {
    const { pushIn } = slamOf();
    expect(pushIn).toEqual([[SLAM.pushIn, SLAM.pushInSeconds]]);
    expect(SLAM.pushIn).toBeGreaterThan(0);
    expect(SLAM.pushIn).toBeLessThanOrEqual(0.1);
    expect(SLAM.pushInSeconds).toBeCloseTo(0.15, 9);
    const [[stronger]] = slamOf(SLAM, [{ ...SLAMMED, scale: 2 }]).pushIn as [[number]];
    expect(stronger).toBeCloseTo(2 * SLAM.pushIn, 9);
  });

  it('raises its dome over all it hits, and kicks and shakes the view harder than any blow of the fists before it', () => {
    const { dome, kickView, shakeView } = slamOf();
    expect(dome[0]!.slice(0, 3)).toEqual([6, 4, 1.9 * HIT_LOOKS.slam.domeSize]);
    const hookKick = PUNCH_IMPACT.screenKick * HIT_LOOKS.hook.kick;
    const hookShake = PUNCH_IMPACT.screenShake * HIT_LOOKS.hook.shake;
    expect(kickView[0]![2]).toBeGreaterThan(hookKick);
    expect(shakeView[0]![0]).toBeGreaterThan(hookShake);
  });

  it('draws nothing its look turns off, and nothing for any other signal', () => {
    const off = slamOf({ ...SLAM, cracks: 0, pushIn: 0, dust: 0 });
    expect([off.cracks, off.pushIn, off.dust]).toEqual([[], [], []]);
    expect(slamOf(SLAM, [{ ...SLAMMED, name: 'swingLanded' }]).cracks).toEqual([]);
  });
});
