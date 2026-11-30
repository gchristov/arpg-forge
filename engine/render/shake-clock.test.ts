import { describe, expect, it } from 'vitest';
import { ShakeClock } from './shake-clock';

/** How many of `frames` frames, each `frameSeconds` long, a clock picks a new offset on. */
function picks(clock: ShakeClock, frameSeconds: number, frames: number): number {
  let count = 0;
  for (let frame = 0; frame < frames; frame++) if (clock.tick(frameSeconds)) count++;
  return count;
}

describe('ShakeClock', () => {
  it('picks a new offset every frame when the frame rate is its rate', () => {
    expect(picks(new ShakeClock(60), 1 / 60, 120)).toBe(120);
  });

  it('still picks every frame when frame times wobble around its rate', () => {
    const clock = new ShakeClock(60);
    for (let frame = 0; frame < 600; frame++) expect(clock.tick(frame % 2 ? 1 / 60 - 0.0004 : 1 / 60 + 0.0004)).toBe(true);
  });

  it('picks at its rate whatever the frame rate, when frames come faster', () => {
    for (const fps of [60, 120, 144, 240]) expect(Math.abs(picks(new ShakeClock(20), 1 / fps, 3 * fps) - 60)).toBeLessThanOrEqual(1);
  });

  it('picks every frame when frames come slower than its rate, without catching up once they speed up', () => {
    const clock = new ShakeClock(60);
    expect(picks(clock, 1 / 20, 10)).toBe(10);
    expect(Math.abs(picks(clock, 1 / 240, 240) - 60)).toBeLessThanOrEqual(1);
  });

  it('picks straight away after a reset', () => {
    const clock = new ShakeClock(10);
    expect(clock.tick(1 / 60)).toBe(true);
    expect(clock.tick(1 / 60)).toBe(false);
    clock.reset();
    expect(clock.tick(1 / 60)).toBe(true);
  });
});
