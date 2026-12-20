import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';
import { PunchWindUp } from './punch-wind-up';

const HERO = 1;
const swung = (seconds: number, actorId = HERO): SimEvent => ({ type: 'Signal', name: SWING_SIGNALS.swung, x: 0, y: 0, actorId, seconds });
const landed: SimEvent = { type: 'Signal', name: SWING_SIGNALS.landed, x: 0, y: 0, enemyId: 7, dirX: 1, dirY: 0 };
const missed: SimEvent = { type: 'Signal', name: SWING_SIGNALS.missed, x: 0, y: 0 };

function wound(seconds: number, after: number): PunchWindUp {
  const windUp = new PunchWindUp(HERO);
  windUp.react([swung(seconds)]);
  windUp.advance(after);
  return windUp;
}

describe('a fist winding up', () => {
  it('charges from nothing to full over the wind-up the rules sent, and holds there', () => {
    expect(wound(0.2, 0).charge).toBe(0);
    expect(wound(0.2, 0.1).charge).toBeCloseTo(0.5, 9);
    expect(wound(0.2, 0.5).charge).toBe(1);
    expect(wound(0.2, 0.1).shown).toBe(1);
  });

  it('goes out at once as the blow lands, into its burst', () => {
    const windUp = wound(0.2, 0.2);
    windUp.react([landed]);
    expect([windUp.windingUp, windUp.shown]).toEqual([false, 0]);
  });

  it('dies away fast after a miss, or a swing cut short', () => {
    for (const end of [(w: PunchWindUp) => w.react([missed]), (w: PunchWindUp) => w.cancel()]) {
      const windUp = wound(0.2, 0.2);
      end(windUp);
      expect(windUp.shown).toBe(1);
      windUp.advance(0.04);
      expect(windUp.shown).toBeGreaterThan(0);
      expect(windUp.shown).toBeLessThan(1);
      windUp.advance(0.1);
      expect(windUp.shown).toBe(0);
    }
  });

  it('winds up only for U-7\'s own swings that have a wind-up', () => {
    const windUp = new PunchWindUp(HERO);
    windUp.react([swung(0.2, 9), swung(0)]);
    expect(windUp.windingUp).toBe(false);
  });
});
