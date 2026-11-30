import { describe, expect, it } from 'vitest';
import { floatingTextOpacity, type FloatingTextLook } from './world-labels';

const LOOK: FloatingTextLook = { seconds: 1.1, rise: 0.75, fade: { from: 1.4, perSecond: 1.3 } };

describe('floatingTextOpacity', () => {
  it('holds text solid while its fade starts above 1, then fades it to nothing', () => {
    expect(floatingTextOpacity(LOOK, 0)).toBe(1);
    expect(floatingTextOpacity(LOOK, 0.3)).toBe(1);
    expect(floatingTextOpacity(LOOK, 0.7)).toBeCloseTo(0.49);
    expect(floatingTextOpacity(LOOK, 1.2)).toBe(0);
  });
});
