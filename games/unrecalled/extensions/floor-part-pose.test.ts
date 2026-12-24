import { describe, expect, it } from 'vitest';
import { floorPartPose, type FloorPartMotion, type FloorPartPose } from './floor-part-pose';

const MOTION: FloorPartMotion = { hover: { height: 0.3, bob: 0.05, bobHz: 0.5 }, spinHz: 0.25, fall: { height: 0.6 }, fadeSeconds: 2 };
const RULES = { seconds: 60, settleSeconds: 0.5 };
const PART = { id: 0, droppedAt: 0 };

const pose = (now: number, seconds: number, motion = MOTION, part = PART): FloorPartPose =>
  floorPartPose(part, now, seconds, motion, RULES, { height: 0, turn: 0, shown: 0 });

describe('a part on the floor', () => {
  it('falls in from above its hover as it\'s thrown, and hovers once it has landed', () => {
    expect(pose(0, 0).height).toBeCloseTo(0.3 + 0.6);
    expect(pose(0.25, 0).height).toBeCloseTo(0.3 + 0.6 * 0.75);
    expect(pose(0.5, 0).height).toBeCloseTo(0.3);
    expect(pose(10, 0).height).toBeCloseTo(0.3);
  });

  it('bobs its bob up and down about its hover, once every 1 / bobHz seconds', () => {
    expect(pose(10, 0.5).height).toBeCloseTo(0.35);
    expect(pose(10, 1).height).toBeCloseTo(0.3);
    expect(pose(10, 1.5).height).toBeCloseTo(0.25);
    expect(pose(10, 2.5).height).toBeCloseTo(0.35);
  });

  it('spins round at spinHz turns a second, steadily', () => {
    const start = pose(10, 0).turn;
    expect(pose(10, 1).turn - start).toBeCloseTo(Math.PI / 2);
    expect(pose(10, 4).turn - start).toBeCloseTo(Math.PI * 2);
  });

  it('bobs and turns out of step with the parts by it', () => {
    const other = { id: 1, droppedAt: 0 };
    expect(pose(10, 0.3, MOTION, other).turn).not.toBeCloseTo(pose(10, 0.3).turn);
    expect(pose(10, 0.3, MOTION, other).height).not.toBeCloseTo(pose(10, 0.3).height);
  });

  it('stays still with no bob and no spin', () => {
    const still = { ...MOTION, hover: { ...MOTION.hover, bob: 0 }, spinHz: 0 };
    expect([pose(10, 0.7, still).height, pose(10, 0.7, still).turn]).toEqual([pose(10, 3, still).height, pose(10, 3, still).turn]);
  });

  it('is shown in full until its last fadeSeconds on the floor, then fades out to nothing', () => {
    expect(pose(0, 0).shown).toBe(1);
    expect(pose(58, 0).shown).toBe(1);
    expect(pose(59, 0).shown).toBeCloseTo(0.5);
    expect(pose(60, 0).shown).toBe(0);
    expect(pose(61, 0).shown).toBe(0);
  });
});
