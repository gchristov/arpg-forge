import { describe, expect, it } from 'vitest';
import { heatColour, heatCss } from './heat-colour';

const COLOURS = { cool: 0x0080ff, warm: 0xffa000, hot: 0xff2000 };

describe('heat colour', () => {
  it('is cool while full, warm half drained and hot once empty, mixing between them', () => {
    expect(heatColour(COLOURS, 0)).toBe(0x0080ff);
    expect(heatColour(COLOURS, 0.5)).toBe(0xffa000);
    expect(heatColour(COLOURS, 1)).toBe(0xff2000);
    expect(heatColour(COLOURS, 0.75)).toBe(0xff6000);
    expect(heatColour(COLOURS, 2)).toBe(0xff2000);
  });

  it('reads as a CSS colour', () => {
    expect(heatCss(COLOURS, 0)).toBe('#0080ff');
  });
});
