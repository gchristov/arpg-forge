import { describe, expect, it } from 'vitest';
import { beyond, scanDown, scanStrength, scanWidth } from './scan-beam';

describe('beyond', () => {
  it('carries a beam on past what it passes through, on the same line, the given times as far', () => {
    const eye = { x: 0, y: 0, h: 2 };
    const out = { x: 0, y: 0, h: 0 };
    expect(beyond(eye, { x: 2, y: 1, h: 1 }, 2, out)).toEqual({ x: 4, y: 2, h: 0 });
    expect(beyond(eye, { x: 2, y: 1, h: 1 }, 1, out)).toEqual({ x: 2, y: 1, h: 1 });
  });
});

describe('scanDown', () => {
  it('reads from the top down to the bottom over its sweep, easing in and out, then stays at the bottom', () => {
    expect(scanDown(0, 0.7)).toBe(0);
    expect(scanDown(0.35, 0.7)).toBeCloseTo(0.5);
    expect(scanDown(0.1, 0.7)).toBeLessThan(0.1 / 0.7);
    expect(scanDown(0.7, 0.7)).toBeCloseTo(1);
    expect(scanDown(1, 0.7)).toBe(1);
    expect(scanDown(0, 0)).toBe(1);
  });
});

describe('scanWidth', () => {
  it('is full while it sweeps down, then closes to nothing by the end as it locks on', () => {
    expect(scanWidth(0.5, 0.7)).toBe(1);
    expect(scanWidth(0.7, 0.7)).toBe(1);
    expect(scanWidth(0.85, 0.7)).toBeCloseTo(0.5);
    expect(scanWidth(1, 0.7)).toBe(0);
  });
});

describe('scanStrength', () => {
  it('rises over its fade-in, then stays full to the end', () => {
    expect(scanStrength(0, 0.2)).toBe(0);
    expect(scanStrength(0.1, 0.2)).toBeCloseTo(0.5);
    expect(scanStrength(0.2, 0.2)).toBe(1);
    expect(scanStrength(1, 0.2)).toBe(1);
    expect(scanStrength(0, 0)).toBe(1);
  });
});
