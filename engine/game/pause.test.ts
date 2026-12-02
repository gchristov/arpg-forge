import { describe, expect, it } from 'vitest';
import { Pause } from './pause';

describe('Pause', () => {
  it('passes every frame through whole while nothing is stopped', () => {
    const pause = new Pause();
    expect(pause.pass(1 / 60)).toBe(1 / 60);
    expect(pause.stoppedSeconds).toBe(0);
  });

  it('passes no time while stopped, then the rest of the frame the stop ends in', () => {
    const pause = new Pause();
    pause.stopFor(0.05);
    expect(pause.pass(0.02)).toBe(0);
    expect(pause.pass(0.02)).toBe(0);
    expect(pause.pass(0.02)).toBeCloseTo(0.01);
    expect(pause.pass(0.02)).toBe(0.02);
    expect(pause.stoppedSeconds).toBeCloseTo(0.05);
  });

  it('keeps the longer of two stops rather than adding them', () => {
    const pause = new Pause();
    pause.stopFor(0.06);
    pause.stopFor(0.02);
    expect(pause.pass(0.05)).toBe(0);
    expect(pause.pass(0.05)).toBeCloseTo(0.04);
  });
});
