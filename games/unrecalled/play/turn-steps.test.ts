import { describe, expect, it } from 'vitest';
import { TurnSteps } from './turn-steps';

describe('TurnSteps', () => {
  it('counts an actor as turning while its facing changes, and a little after, then not once it has settled', () => {
    const steps = new TurnSteps(0.2);
    expect(steps.turning(1, 1, 0, 1 / 60)).toBe(false);
    expect(steps.turning(1, Math.cos(0.05), Math.sin(0.05), 1 / 60)).toBe(true);
    expect(steps.turning(1, Math.cos(0.05), Math.sin(0.05), 0.1)).toBe(true);
    expect(steps.wasTurning(1)).toBe(true);
    expect(steps.turning(1, Math.cos(0.05), Math.sin(0.05), 0.15)).toBe(false);
    expect(steps.wasTurning(1)).toBe(false);
  });

  it('keeps each actor apart', () => {
    const steps = new TurnSteps(0.2);
    steps.turning(1, 1, 0, 1 / 60);
    steps.turning(2, 1, 0, 1 / 60);
    steps.turning(1, 0, 1, 1 / 60);
    expect([steps.wasTurning(1), steps.wasTurning(2)]).toEqual([true, false]);
  });
});
