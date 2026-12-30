import { describe, expect, it } from 'vitest';
import { DASH_MOVE } from '../extensions/dash';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import { currentLevel } from '../rules/state';
import { arena, OPEN_ROOM } from '../rules/testing';
import { PAD_BUTTON, type PadButton } from '../../../engine/input/gamepad';
import { attackAgain, groundDirection, keyCommand, keyOf, keysPush, padCommands, padStartsPlay, schemeOf } from './controls';

describe('keys', () => {
  it('attack on space, patch on Q, dash on Shift, the palm blast on E, Link on R, and swap or keep a part on F and G, in either case, and do nothing for other keys', () => {
    expect(keyCommand(' ')).toEqual({ type: 'attackNearest' });
    expect(keyCommand('q')).toEqual({ type: 'heal' });
    expect(keyCommand('Q')).toEqual({ type: 'heal' });
    expect(keyCommand('Shift')).toEqual({ type: 'move', name: DASH_MOVE });
    expect(keyCommand('f')).toEqual({ type: 'choosePart', swap: true });
    expect(keyCommand('G')).toEqual({ type: 'choosePart', swap: false });
    expect(keyCommand('2')).toBe(null);
    expect(keyCommand('e')).toEqual({ type: 'palmBlast' });
    expect(keyCommand('E')).toEqual({ type: 'palmBlast' });
    expect(keyCommand('x')).toBe(null);
    expect(keyCommand('r')).toEqual({ type: 'link' });
    expect(keyCommand('t')).toBe(null);
    expect(keyCommand('1')).toBe(null);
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
  it('with fists, presses every step U-7 is free, so the next swing follows as soon as it can, but not during a Link', () => {
    const state = createGameState(unrecalledContent(), 1, 'arena');
    state.hero.targetId = 1;
    state.hero.attackCooldown = 0.2;
    expect(attackAgain(state)).toBe(true);
    state.hero.move = { name: 'link', targetId: null, memory: {} };
    expect(attackAgain(state)).toBe(false);
  });

  it('without the fists\' attack, attacks again once U-7 is free and has nothing to fight, and not while it fights or falls', () => {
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
  it('plays fingers and pens by touch, the mouse and keys as on a computer, and a pad as a pad', () => {
    expect(['touch', 'pen', 'mouse', 'keyboard', 'gamepad'].map((kind) => schemeOf(kind as Parameters<typeof schemeOf>[0])))
      .toEqual(['touch', 'touch', 'pc', 'pc', 'pad']);
  });

  it('reads Space by where it sits as well as by what it types, as some keyboards name it otherwise or not at all', () => {
    for (const key of [' ', 'Spacebar', 'Unidentified', '']) {
      expect(keyCommand(keyOf({ key, code: 'Space' }))).toEqual({ type: 'attackNearest' });
    }
    expect(keyOf({ key: 'Spacebar', code: '' })).toBe(' ');
    expect(keyOf({ key: 'q', code: 'KeyQ' })).toBe('q');
  });
});

describe('the pad', () => {
  const pressing = (...buttons: PadButton[]) => ({ pressed: (b: PadButton) => buttons.includes(b) });

  it('lays its buttons out as Diablo IV: attacks on the bottom face button, dashes on the right, the EMP on the top, patches on the left bumper, Links on the right trigger and chooses a part on the d-pad', () => {
    const { bottom, top, right, leftBumper, rightTrigger, rightArrow, leftArrow } = PAD_BUTTON;
    expect(padCommands(pressing(bottom), false)).toEqual([{ type: 'attackNearest' }]);
    expect(padCommands(pressing(right), false)).toEqual([{ type: 'move', name: DASH_MOVE }]);
    expect(padCommands(pressing(top), false)).toEqual([{ type: 'palmBlast' }]);
    expect(padCommands(pressing(leftBumper), false)).toEqual([{ type: 'heal' }]);
    expect(padCommands(pressing(rightTrigger), false)).toEqual([{ type: 'link' }]);
    expect(padCommands(pressing(rightArrow), false)).toEqual([{ type: 'choosePart', swap: true }]);
    expect(padCommands(pressing(leftArrow), false)).toEqual([{ type: 'choosePart', swap: false }]);
    expect(padCommands(pressing(PAD_BUTTON.select, PAD_BUTTON.up, PAD_BUTTON.left), false)).toEqual([]);
  });

  it('only gets U-7 back up once it has fallen, from any face button', () => {
    expect(padCommands(pressing(PAD_BUTTON.top), true)).toEqual([{ type: 'respawn' }]);
    expect(padCommands(pressing(PAD_BUTTON.rightBumper), true)).toEqual([]);
  });

  it('starts play from the title on a face button or Options, not on the rumble button', () => {
    expect(padStartsPlay(pressing(PAD_BUTTON.bottom))).toBe(true);
    expect(padStartsPlay(pressing(PAD_BUTTON.start))).toBe(true);
    expect(padStartsPlay(pressing(PAD_BUTTON.select))).toBe(false);
  });
});
