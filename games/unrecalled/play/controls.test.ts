import { describe, expect, it } from 'vitest';
import { EMP_SLOT } from '../content/hero';
import { DASH_MOVE } from '../extensions/dash';
import { readyForPractice } from '../levels/arena';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import { wearNothing } from '../extensions/slots';
import { newUnrecalledData } from '../extensions/unrecalled-state';
import { currentLevel } from '../rules/state';
import { arena, OPEN_ROOM } from '../rules/testing';
import { attackAgain, groundDirection, keyCommand, keysPush, schemeOf } from './controls';

describe('keys', () => {
  const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
  state.game = newUnrecalledData();

  it('attack on space, patch on Q, swap weapons on R, the EMP on 1 and dash on Shift, in either case', () => {
    expect(keyCommand(' ', state)).toEqual({ type: 'attackNearest' });
    expect(keyCommand('q', state)).toEqual({ type: 'heal' });
    expect(keyCommand('Q', state)).toEqual({ type: 'heal' });
    expect(keyCommand('r', state)).toEqual({ type: 'swapWeapon' });
    expect(keyCommand('1', state)).toEqual({ type: 'useSkill', slot: EMP_SLOT });
    expect(keyCommand('Shift', state)).toEqual({ type: 'move', name: DASH_MOVE });
    expect(keyCommand('2', state)).toBe(null);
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

describe('the movement keys', () => {
  const push = (...codes: string[]) => keysPush(new Set(codes), { x: 0, y: 0 });

  it('push up, left, down and right on screen, diagonally together, and nowhere when they cancel out', () => {
    expect([push('KeyW'), push('KeyA'), push('KeyS'), push('KeyD')]).toEqual([
      { x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 },
    ]);
    expect(push('KeyW', 'KeyD').x).toBeCloseTo(Math.SQRT1_2);
    expect(push('KeyW', 'KeyD').y).toBeCloseTo(-Math.SQRT1_2);
    expect(push('KeyA', 'KeyD', 'KeyE')).toEqual({ x: 0, y: 0 });
  });

  it('walk U-7 the way they push on screen through the isometric camera, like the stick', () => {
    // Seen from the south-east corner: one tile east runs down-right on screen and one tile south down-left.
    const east = { x: 30, y: 15 };
    const south = { x: -30, y: 15 };
    const ground = (...codes: string[]) => {
      const p = push(...codes);
      return groundDirection(p.x, p.y, east, south, { x: 0, y: 0 });
    };
    // Up the screen is north-west on the ground, right is north-east, and down is back south-east.
    expect(ground('KeyW').x).toBeCloseTo(-Math.SQRT1_2);
    expect(ground('KeyW').y).toBeCloseTo(-Math.SQRT1_2);
    expect(ground('KeyD').x).toBeCloseTo(Math.SQRT1_2);
    expect(ground('KeyD').y).toBeCloseTo(-Math.SQRT1_2);
    expect(ground('KeyS').x).toBeCloseTo(Math.SQRT1_2);
    expect(ground('KeyS').y).toBeCloseTo(Math.SQRT1_2);
  });
});

describe('holding the attack button', () => {
  it('with fists, presses every step U-7 is free, so the next swing follows as soon as it can', () => {
    const state = createGameState(unrecalledContent(), 1, 'arena');
    readyForPractice(state);
    state.hero.targetId = 1;
    state.hero.attackCooldown = 0.2;
    expect(attackAgain(state)).toBe(true);
    state.hero.move = { name: DASH_MOVE, targetId: null, memory: {} };
    expect(attackAgain(state)).toBe(false);
  });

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
