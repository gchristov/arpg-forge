import { describe, expect, it } from 'vitest';
import { fallLean, fallLift, justLanded, type FallLook } from './falls';

const LOOK: FallLook = { seconds: 0.4, tip: 0.3, landingWindow: 0.5, dustSize: 1, dustColour: 0, dustSeconds: 0.5, shards: 3 };

describe('a flying machine falling as it dies', () => {
  it('drops from where it floated to the floor, speeding up, and tips over as it goes', () => {
    expect([fallLift(LOOK, 0.8, 0), fallLean(LOOK, 0)]).toEqual([0.8, 0]);
    const early = 0.8 - fallLift(LOOK, 0.8, 0.1);
    const late = fallLift(LOOK, 0.8, 0.3) - fallLift(LOOK, 0.8, 0.4);
    expect(late).toBeGreaterThan(early);
    expect([fallLift(LOOK, 0.8, 5), fallLean(LOOK, 5)]).toEqual([0, 0.3]);
  });

  it('has just landed from touching down until the landing window is past', () => {
    expect(justLanded(LOOK, 0.39)).toBe(false);
    expect(justLanded(LOOK, 0.4)).toBe(true);
    expect(justLanded(LOOK, 0.85)).toBe(true);
    expect(justLanded(LOOK, 0.9)).toBe(false);
  });
});
