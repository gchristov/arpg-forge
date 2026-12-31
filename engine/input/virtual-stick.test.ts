import { describe, expect, it } from 'vitest';
import { VirtualStick, type StickSettings } from './virtual-stick';

const SETTINGS: StickSettings = {
  radius: 100, deadZone: 0.2, tapSlop: 10, pointerTypes: ['touch'], area: (x) => x < 500,
};
const touch = (x: number, y: number) => ({ x, y, pointerType: 'touch' });

/** A stick pressed at (100, 100) and dragged by (dx, dy). */
function pushed(dx: number, dy: number): VirtualStick {
  const stick = new VirtualStick(SETTINGS);
  stick.claims(1, touch(100, 100));
  stick.move(1, 100 + dx, 100 + dy);
  return stick;
}

describe('VirtualStick', () => {
  it('points the way it is dragged, all the way once dragged as far as its radius or further', () => {
    const right = pushed(150, 0);
    expect(right.active).toBe(true);
    expect([right.x, right.y]).toEqual([1, 0]);
    const upLeft = pushed(-100, -100);
    expect(upLeft.x).toBeCloseTo(-Math.SQRT1_2);
    expect(upLeft.y).toBeCloseTo(-Math.SQRT1_2);
  });

  it('pushes in proportion past the dead zone, and not at all inside it', () => {
    expect(pushed(0, 60).y).toBeCloseTo(0.5);
    const resting = pushed(0, 15);
    expect(resting.active).toBe(true);
    expect([resting.x, resting.y]).toEqual([0, 0]);
  });

  it('hands a press that barely moves back as a tap, and a drag not', () => {
    const tapped = pushed(4, 3);
    expect(tapped.active).toBe(false);
    expect(tapped.release(1)).toBe(true);
    const dragged = pushed(30, 0);
    expect(dragged.release(1)).toBe(false);
    expect([dragged.active, dragged.x, dragged.y]).toEqual([false, 0, 0]);
  });

  it('stays a drag once dragged, even back over where it started', () => {
    const stick = pushed(40, 0);
    stick.move(1, 101, 100);
    expect(stick.active).toBe(true);
    expect(stick.release(1)).toBe(false);
  });

  it('held in place, points the way the thumb slides from where it landed, however far off its middle that is', () => {
    const stick = new VirtualStick({ ...SETTINGS, fixed: true });
    // Landing right of the stick's middle and sliding straight up goes up from the first push, never right.
    stick.claims(1, touch(170, 100));
    stick.move(1, 171, 99);
    expect(stick.active).toBe(false);
    stick.move(1, 170, 88);
    expect(stick.active).toBe(true);
    expect(stick.x).toBe(0);
    expect(stick.y).toBeLessThanOrEqual(0);
    stick.move(1, 170, 50);
    expect([stick.x, stick.y]).toEqual([0, -(0.5 - 0.2) / 0.8]);
  });

  it('takes only presses in its area, of its pointer types, one at a time', () => {
    const stick = new VirtualStick(SETTINGS);
    expect(stick.claims(1, touch(600, 100))).toBe(false);
    expect(stick.claims(1, { x: 100, y: 100, pointerType: 'mouse' })).toBe(false);
    expect(stick.claims(1, touch(100, 100))).toBe(true);
    expect(stick.claims(2, touch(200, 100))).toBe(false);
    stick.move(2, 400, 100);
    expect(stick.active).toBe(false);
  });
});
