import { describe, expect, it } from 'vitest';
import { stepsRound, TurnSteps } from './turn-steps';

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

  it('steps round only a heavy machine standing and turning, never while it winds up or swings, so its blow shows', () => {
    const heavy = { turnPace: 0.9 };
    const standing = { moving: false, swing: -1, windUp: -1 };
    const yes = () => true;
    expect(stepsRound(heavy, standing, yes)).toBe(true);
    expect(stepsRound(heavy, standing, () => false)).toBe(false);
    expect(stepsRound({}, standing, yes)).toBe(false);
    expect(stepsRound(heavy, { ...standing, windUp: 0.3 }, yes)).toBe(false);
    expect(stepsRound(heavy, { ...standing, swing: 0.2 }, yes)).toBe(false);
    expect(stepsRound(heavy, { ...standing, moving: true }, yes)).toBe(false);
    expect(stepsRound(heavy, { ...standing, dead: true }, yes)).toBe(false);
  });
});
