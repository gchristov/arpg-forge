import { describe, expect, it } from 'vitest';
import { pinchStep } from './gestures';

describe('a pinch', () => {
  it('zooms by how much further apart the fingers are and pans by how far their middle moved', () => {
    const step = pinchStep([{ x: 0, y: 0 }, { x: 100, y: 0 }], [{ x: 10, y: 5 }, { x: 210, y: 5 }]);
    expect(step).toEqual({ scale: 2, dx: 60, dy: 5 });
  });
});
