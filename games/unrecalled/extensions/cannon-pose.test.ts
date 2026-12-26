import { describe, expect, it } from 'vitest';
import { cannonOnShoulder, type CannonPose } from './cannon-pose';

const MOUNT = { lift: 0.1, inward: 0.02, back: 0.05 };
const pose = (): CannonPose => ({ x: 0, y: 0, h: 0, dirX: 0, dirY: 0 });

describe('the cannon on U-7\'s shoulder', () => {
  it('points square to the line of its shoulders, the way U-7 faces, lifted onto the shoulder and set back along it', () => {
    // Shoulders across x, U-7 facing roughly +y.
    const at = cannonOnShoulder({ x: 1, y: 0, h: 1 }, { x: 0, y: 0, h: 1 }, 0.3, 0.9, MOUNT, pose());
    expect(at.dirX).toBeCloseTo(0);
    expect(at.dirY).toBeCloseTo(1);
    expect(at.x).toBeCloseTo(1 - MOUNT.inward);
    expect(at.y).toBeCloseTo(-MOUNT.back);
    expect(at.h).toBeCloseTo(1 + MOUNT.lift);
  });

  it('turns with the shoulders rather than with U-7\'s facing, as its body twists', () => {
    const at = cannonOnShoulder({ x: 1, y: 1, h: 1 }, { x: 0, y: 0, h: 1 }, 0, 1, MOUNT, pose());
    expect(at.dirX).toBeCloseTo(-Math.SQRT1_2);
    expect(at.dirY).toBeCloseTo(Math.SQRT1_2);
  });

  it('points along U-7\'s facing when its shoulders give no line', () => {
    const at = cannonOnShoulder({ x: 0, y: 0, h: 1 }, { x: 0, y: 0, h: 1 }, 0, -2, MOUNT, pose());
    expect([at.dirX, at.dirY]).toEqual([0, -1]);
  });
});
