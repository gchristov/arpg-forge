import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { makeEnemy } from '../rules/spawning';
import { currentLevel } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run } from '../rules/testing';
import { ENEMIES } from './enemies';
import { HERO } from './hero';

/** A sentry fighting by the standard brain, without the calm that would take U-7 for one of its own. */
function sentryAt(x: number) {
  const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
  state.rules.enemies.sentry = { ...ENEMIES.sentry!, brain: undefined, abilities: undefined };
  const sentry = makeEnemy(state, 'sentry', x, 5.5, 1);
  currentLevel(state).enemies.push(sentry);
  return { state, sentry };
}

/** How far the view reaches either side of U-7 on a phone held upright (390 by 844 points), in tiles, as measured. */
const PHONE_VIEW_HALF_WIDTH = 2.88;

/** How far inside the view a sentry's middle stays, in tiles, so a little drift of the camera keeps it there. */
const VIEW_MARGIN = 0.25;

describe('the sentry', () => {
  it('shoots from close enough that its middle is well in view on a phone held upright', () => {
    const { range, radius } = ENEMIES.sentry!;
    expect(range + HERO.radius + radius).toBeLessThanOrEqual(PHONE_VIEW_HALF_WIDTH - VIEW_MARGIN);
  });

  it('walks in and shoots only from within its range', () => {
    const { state, sentry } = sentryAt(12.5);
    const { range } = ENEMIES.sentry!;
    let shots = 0;
    for (let t = 0; t < 6; t += DT) {
      for (const _ of ofType(run(state, DT), 'ShotFired')) {
        shots++;
        expect(dist(sentry.x, sentry.y, state.hero.x, state.hero.y)).toBeLessThanOrEqual(range + state.hero.r + sentry.r);
      }
    }
    expect(shots).toBeGreaterThan(0);
  });

  it('holds its fire while held beyond its range', () => {
    const { state, sentry } = sentryAt(5.5 + ENEMIES.sentry!.range + 1);
    sentry.rootedFor = 5;
    expect(ofType(run(state, 4), 'ShotFired')).toHaveLength(0);
  });
});
