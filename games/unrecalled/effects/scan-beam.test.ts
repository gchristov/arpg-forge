import { describe, expect, it } from 'vitest';
import { scanStrength, scanSweep } from './scan-beam';

describe('scanSweep', () => {
  it('starts at one side, crosses to the other, and settles in the middle by its settling share, held there', () => {
    expect(scanSweep(0, 0.5)).toBeCloseTo(-1);
    const samples = Array.from({ length: 51 }, (_, i) => scanSweep((i / 50) * 0.5, 0.5));
    expect(Math.max(...samples)).toBeGreaterThan(0.5);
    for (const s of samples) expect(Math.abs(s)).toBeLessThanOrEqual(1 + 1e-9);
    expect(scanSweep(0.5, 0.5)).toBeCloseTo(0);
    expect(scanSweep(0.8, 0.5)).toBeCloseTo(0);
    expect(scanSweep(1, 0.5)).toBeCloseTo(0);
  });

  it('is settled from the start with no sweep to settle over', () => {
    expect(scanSweep(0, 0)).toBeCloseTo(0);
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
