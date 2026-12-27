import { describe, expect, it } from 'vitest';
import { LastInput, pointerKind, type InputKind } from './last-input';

function pointer(type: string, pointerType: string): Event {
  return Object.assign(new Event(type), { pointerType });
}

describe('LastInput', () => {
  it('follows the kind of input used last, telling listeners only when it changes', () => {
    const target = new EventTarget();
    const input = new LastInput(target, 'touch');
    const changes: InputKind[] = [];
    input.onChange((kind) => changes.push(kind));
    target.dispatchEvent(pointer('pointerdown', 'touch'));
    target.dispatchEvent(pointer('pointermove', 'mouse'));
    target.dispatchEvent(pointer('pointermove', 'mouse'));
    target.dispatchEvent(new Event('keydown'));
    target.dispatchEvent(pointer('pointerdown', 'touch'));
    expect(changes).toEqual(['mouse', 'keyboard', 'touch']);
    expect(input.kind).toBe('touch');
  });

  it('hears of input it cannot listen to, such as a pad, from whoever reads it', () => {
    const target = new EventTarget();
    const input = new LastInput(target, 'mouse');
    const changes: InputKind[] = [];
    input.onChange((kind) => changes.push(kind));
    input.use('gamepad');
    input.use('gamepad');
    target.dispatchEvent(pointer('pointermove', 'mouse'));
    expect(changes).toEqual(['gamepad', 'mouse']);
  });
});

describe('pointerKind', () => {
  it('counts pointers that do not say what they are as the mouse', () => {
    expect(['touch', 'pen', 'mouse', ''].map(pointerKind)).toEqual(['touch', 'pen', 'mouse', 'mouse']);
  });
});
