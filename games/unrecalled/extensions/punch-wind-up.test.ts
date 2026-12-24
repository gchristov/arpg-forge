import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';
import { COMBO_SIGNALS } from './combo';
import { LINK_SIGNALS } from './link';
import { fistOf, FISTS, PunchWindUp } from './punch-wind-up';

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

describe('the fist a blow winds up', () => {
  const swungAs = (kind: string): SimEvent => ({
    type: 'Signal', name: SWING_SIGNALS.swung, x: 0, y: 0, actorId: HERO, seconds: 0.2, kind,
  });

  it('is the left for the punch and the right for the hook, each charging for its own hit', () => {
    const punch = new PunchWindUp(HERO);
    punch.react([swungAs('punch')]);
    const hook = new PunchWindUp(HERO);
    hook.react([swungAs('hook')]);
    expect([punch.windingUp, punch.fist?.hand, punch.fist?.elbow]).toEqual([true, 'hand_l', 'lowerarm_l']);
    expect([hook.windingUp, hook.fist?.hand, hook.fist?.elbow]).toEqual([true, 'hand_r', 'lowerarm_r']);
    expect([punch.fist!.hit, hook.fist!.hit]).toEqual(['punch', 'hook']);
  });

  it('charges the hook over its wind-up as it does the punch', () => {
    const windUp = new PunchWindUp(HERO);
    windUp.react([swungAs('hook')]);
    windUp.advance(0.1);
    expect(windUp.charge).toBeCloseTo(0.5, 9);
    windUp.react([landed]);
    expect(windUp.shown).toBe(0);
  });

  it('is the punch\'s for a swing of no kind, as with no combo', () => {
    expect(fistOf({})).toBe(FISTS.punch);
  });

  it('charges no fist for a swing of the blade, the slam with the blade worn among them', () => {
    expect(fistOf({ kind: 'slam', blade: true })).toBeNull();
    expect(fistOf({ kind: 'slam' })).toBe(FISTS.slam);
  });

  it('charges the slam\'s right fist, the one its clip brings down, for the slam', () => {
    const windUp = new PunchWindUp(HERO);
    windUp.react([swungAs('slam')]);
    windUp.advance(0.1);
    expect([windUp.windingUp, windUp.fist?.hand, windUp.fist?.elbow]).toEqual([true, 'hand_r', 'lowerarm_r']);
    expect(windUp.fist!.hit).toBe('slam');
    expect(windUp.charge).toBeCloseTo(0.5, 9);
  });

  it('puts the slam\'s glow out as it comes down, on nothing as on machines', () => {
    const windUp = new PunchWindUp(HERO);
    windUp.react([swungAs('slam')]);
    windUp.advance(0.1);
    windUp.react([{ type: 'Signal', name: COMBO_SIGNALS.slammed, x: 1, y: 0, kind: 'slam' }]);
    expect([windUp.windingUp, windUp.shown]).toEqual([false, 0]);
  });
});

describe('Link\'s drive', () => {
  const started = (actorId = HERO): SimEvent => ({ type: 'Signal', name: LINK_SIGNALS.started, x: 0, y: 0, actorId, seconds: 0.4 });
  const handIn: SimEvent = { type: 'Signal', name: LINK_SIGNALS.handIn, x: 1, y: 0, enemyId: 7, dirX: 1, dirY: 0 };

  it('charges U-7\'s left fist until the hand goes in, then the glow is gone into the core', () => {
    const windUp = new PunchWindUp(HERO);
    windUp.react([started(9)]);
    expect(windUp.windingUp).toBe(false);
    windUp.react([started()]);
    windUp.advance(0.2);
    expect([windUp.fist, windUp.charge]).toEqual([FISTS.punch, 0.5]);
    windUp.react([handIn]);
    expect([windUp.windingUp, windUp.shown]).toEqual([false, 0]);
  });
});
