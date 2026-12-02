import { describe, expect, it } from 'vitest';
import { PointerInput, type PressClaim } from './pointer';

function pointer(type: string, pointerId: number, x: number, y: number): Event {
  return Object.assign(new Event(type), { pointerId, clientX: x, clientY: y, pointerType: 'touch' });
}

/** Claims presses on the left half, handing each back as a tap when `tap` says so, and counts its moves. */
function leftHalf(tap: boolean): PressClaim & { moves: number } {
  return {
    moves: 0,
    claims: (_id, press) => press.x < 100,
    move() {
      this.moves++;
    },
    release: () => tap,
  };
}

function setup(claim: PressClaim) {
  const element = new EventTarget();
  const input = new PointerInput(element as HTMLElement);
  input.addClaim(claim);
  const press = (type: string, id: number, x: number, y: number): boolean => element.dispatchEvent(pointer(type, id, x, y));
  return { input, press };
}

describe('PointerInput', () => {
  it('gives a claimed press to its claim, never as a tap or a held pointer', () => {
    const claim = leftHalf(false);
    const { input, press } = setup(claim);
    press('pointerdown', 1, 50, 50);
    press('pointermove', 1, 80, 50);
    expect(input.held()).toBe(null);
    press('pointerup', 1, 80, 50);
    expect(input.takeTaps()).toEqual([]);
    expect(claim.moves).toBe(1);
  });

  it('taps where a claimed press started when the claim hands it back', () => {
    const { input, press } = setup(leftHalf(true));
    press('pointerdown', 1, 50, 60);
    press('pointerup', 1, 52, 61);
    expect(input.takeTaps()).toEqual([{ x: 50, y: 60 }]);
  });

  it('drops a claimed press that is cancelled rather than ended', () => {
    const { input, press } = setup(leftHalf(true));
    press('pointerdown', 1, 50, 60);
    press('pointercancel', 1, 50, 60);
    expect(input.takeTaps()).toEqual([]);
  });

  it('taps and holds as before for presses no claim takes, alongside a claimed one', () => {
    const { input, press } = setup(leftHalf(false));
    press('pointerdown', 1, 50, 50);
    press('pointerdown', 2, 150, 50);
    press('pointermove', 2, 160, 70);
    expect(input.takeTaps()).toEqual([{ x: 150, y: 50 }]);
    expect(input.held()).toEqual({ x: 160, y: 70 });
    press('pointerup', 2, 160, 70);
    expect(input.held()).toBe(null);
  });
});
