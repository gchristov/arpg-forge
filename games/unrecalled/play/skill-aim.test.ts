import { describe, expect, it } from 'vitest';
import { dragPush } from './skill-aim';

const DRAG = { radius: 100, slop: 10 };

describe('dragPush', () => {
  it('is a tap while the drag stays within its slop', () => {
    expect(dragPush(6, -6, DRAG, { x: 0, y: 0 })).toBeNull();
  });

  it('aims the way it is dragged, as far as the share of the drag radius it covers', () => {
    const push = dragPush(0, -50, DRAG, { x: 0, y: 0 })!;
    expect(push.x).toBeCloseTo(0, 6);
    expect(push.y).toBeCloseTo(-0.5, 6);
  });

  it('aims no further than the power reaches, however far it is dragged', () => {
    const push = dragPush(300, 400, DRAG, { x: 0, y: 0 })!;
    expect(push.x).toBeCloseTo(0.6, 6);
    expect(push.y).toBeCloseTo(0.8, 6);
  });
});
