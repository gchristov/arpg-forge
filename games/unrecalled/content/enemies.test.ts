import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { makeEnemy } from '../rules/spawning';
import { currentLevel } from '../rules/state';
import { arena, DT, ofType, OPEN_ROOM, run } from '../rules/testing';
import { ENEMIES } from './enemies';
import { HERO, U7_FIGHTING } from './hero';

const HERO_PUNCH = U7_FIGHTING.basicAttack;

/** A sentry fighting by the standard brain, without the part it may carry. */
function sentryAt(x: number) {
  const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
  state.rules.enemies.sentry = { ...ENEMIES.sentry!, abilities: undefined };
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

  it('backs away from U-7 close by too slowly to slip out of a punch\'s reach while it winds up', () => {
    const { state, sentry } = sentryAt(6.5);
    const { windUp, reach } = HERO_PUNCH;
    const x = sentry.x;
    run(state, windUp);
    expect(sentry.x).toBeGreaterThan(x);
    expect(sentry.x - x).toBeLessThan(reach / 2);
  });
});

describe('the machines\' drops', () => {
  it('leave a patch kit often enough to keep a fight going: about one kill in five, more from the tougher ones', () => {
    const chanceOf = (kind: string) => ENEMIES[kind]!.drops.healingChance ?? 0;
    expect(chanceOf('crawler')).toBeGreaterThanOrEqual(0.1);
    expect(chanceOf('loader')).toBeGreaterThan(chanceOf('crawler'));
    expect(chanceOf('sentry')).toBeGreaterThan(chanceOf('crawler'));
  });
});
