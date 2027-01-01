import { describe, expect, it } from 'vitest';
import type { Move } from '../rules/moves/move';
import { moveLean, type MoveLean } from './move-leans';

const LEANS: Record<string, MoveLean> = { thrust: { lean: 0.4, rise: [0.2, 0.4], fall: [0.7, 0.9] } };

const at = (clip: string | null, seconds: number): Move => ({
  type: 'strike', name: clip ?? 'walk', clip, seconds, length: 1, open: false, startedAt: 0,
});

describe('moveLean', () => {
  it('leans into a move by its clip, coming in and going back over its shares of the move', () => {
    expect(moveLean(at('thrust', 0.1), LEANS)).toBe(0);
    expect(moveLean(at('thrust', 0.3), LEANS)).toBeCloseTo(0.2);
    expect(moveLean(at('thrust', 0.5), LEANS)).toBeCloseTo(0.4);
    expect(moveLean(at('thrust', 0.8), LEANS)).toBeCloseTo(0.2);
    expect(moveLean(at('thrust', 0.95), LEANS)).toBe(0);
  });

  it('leans not at all for a move its look gives no lean, or none at all', () => {
    expect(moveLean(at('slash', 0.5), LEANS)).toBe(0);
    expect(moveLean(at(null, 0.5), LEANS)).toBe(0);
    expect(moveLean(at('thrust', 0.5), undefined)).toBe(0);
  });
});
