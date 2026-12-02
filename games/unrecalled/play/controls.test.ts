import { describe, expect, it } from 'vitest';
import { EMP_SLOT } from '../content/hero';
import { DASH_MOVE } from '../extensions/dash';
import { wearNothing } from '../extensions/slots';
import { newUnrecalledData } from '../extensions/unrecalled-state';
import { currentLevel } from '../rules/state';
import { arena, OPEN_ROOM } from '../rules/testing';
import { attackAgain, groundDirection, keyCommand, schemeOf } from './controls';

describe('keys', () => {
  const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
  state.game = newUnrecalledData();

  it('attack on space, patch on Q, swap weapons on R and the part skills on 1 and 2, in either case', () => {
    expect(keyCommand(' ', state)).toEqual({ type: 'attackNearest' });
    expect(keyCommand('q', state)).toEqual({ type: 'heal' });
    expect(keyCommand('Q', state)).toEqual({ type: 'heal' });
    expect(keyCommand('r', state)).toEqual({ type: 'swapWeapon' });
    expect(keyCommand('1', state)).toEqual({ type: 'useSkill', slot: EMP_SLOT });
    expect(keyCommand('2', state)).toEqual({ type: 'move', name: DASH_MOVE });
  });

  it('do nothing for Link with nothing to Link with, nor for keys of no action', () => {
    expect(keyCommand('e', state)).toBe(null);
    expect(keyCommand('x', state)).toBe(null);
  });

  it('do nothing for a swap where U-7 wears parts, which it changes weapons by', () => {
    const wearing = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
    wearing.game = newUnrecalledData();
    wearNothing(wearing);
    expect(keyCommand('r', wearing)).toBe(null);
  });
});

describe('the stick', () => {
  it('steers the ground the way it is pushed on screen, as far as it is pushed', () => {
    // Looking straight down, with one tile east 40 pixels right and one south 40 pixels down.
    const flat = groundDirection(0.5, 0, { x: 40, y: 0 }, { x: 0, y: 40 }, { x: 0, y: 0 });
    expect(flat).toEqual({ x: 0.5, y: 0 });
    // Turned a quarter, east runs up the screen and south to the right: pushing up steers east.
    const turned = groundDirection(0, -1, { x: 0, y: -30 }, { x: 30, y: 0 }, { x: 0, y: 0 });
    expect(turned.x).toBeCloseTo(1);
    expect(turned.y).toBeCloseTo(0);
  });

  it('steers the same way on the ground whichever way the camera foreshortens it', () => {
    // A tilted camera squashes south to half the height of east: up-right on screen is still north-east on the ground.
    const tilted = groundDirection(Math.SQRT1_2, -Math.SQRT1_2, { x: 40, y: 0 }, { x: 0, y: 20 }, { x: 0, y: 0 });
    expect(Math.atan2(tilted.y, tilted.x)).toBeCloseTo(Math.atan2(-2, 1));
    expect(Math.hypot(tilted.x, tilted.y)).toBeCloseTo(1);
  });
});

describe('holding the attack button', () => {
  it('attacks again once U-7 is free and has nothing to fight, and not while it fights or falls', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 6.3, y: 5.5 }]);
    expect(attackAgain(state)).toBe(true);
    state.hero.targetId = currentLevel(state).enemies[0]!.id;
    expect(attackAgain(state)).toBe(false);
    state.hero.targetId = null;
    state.hero.attackCooldown = 0.2;
    expect(attackAgain(state)).toBe(false);
    state.hero.attackCooldown = 0;
    state.hero.dead = true;
    expect(attackAgain(state)).toBe(false);
  });
});

describe('schemeOf', () => {
  it('plays fingers and pens by touch, and the mouse and keys as on a computer', () => {
    expect(['touch', 'pen', 'mouse', 'keyboard'].map((kind) => schemeOf(kind as Parameters<typeof schemeOf>[0])))
      .toEqual(['touch', 'touch', 'pc', 'pc']);
  });
});
