import { describe, expect, it, vi } from 'vitest';
import { GamepadReader, PAD_BUTTON, rumble, stickPush, type PadLike, type RumbleMotors } from './gamepad';

function pad(down: number[] = [], axes: number[] = [0, 0], vibrationActuator?: RumbleMotors): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 }));
  return { connected: true, buttons, axes, vibrationActuator };
}

describe('stickPush', () => {
  it('counts a push inside the dead zone as none, and stretches the rest to reach 1', () => {
    const out = { x: 0, y: 0 };
    expect(stickPush(0.1, -0.1, 0.2, out)).toEqual({ x: 0, y: 0 });
    expect(stickPush(1, 0, 0.2, out)).toEqual({ x: 1, y: 0 });
    stickPush(0, 0.6, 0.2, out);
    expect(out.x).toBe(0);
    expect(out.y).toBeCloseTo(0.5);
  });

  it('never pushes further than 1, even from a stick reporting past its rim on a diagonal', () => {
    const out = stickPush(1, 1, 0.2, { x: 0, y: 0 });
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
  });
});

describe('GamepadReader', () => {
  it('tells a button going down from one held down', () => {
    let pads = [pad()];
    const reader = new GamepadReader(() => pads);
    reader.read();
    pads = [pad([PAD_BUTTON.left])];
    expect(reader.read()).toBe(true);
    expect(reader.pressed(PAD_BUTTON.left)).toBe(true);
    expect(reader.down(PAD_BUTTON.left)).toBe(true);
    expect(reader.read()).toBe(false);
    expect(reader.pressed(PAD_BUTTON.left)).toBe(false);
    expect(reader.down(PAD_BUTTON.left)).toBe(true);
    pads = [pad()];
    reader.read();
    expect(reader.down(PAD_BUTTON.left)).toBe(false);
  });

  it('counts a trigger as down once pressed past halfway', () => {
    const trigger = (value: number): PadLike => {
      const p = pad();
      const buttons = p.buttons.map((b, i) => (i === PAD_BUTTON.rightTrigger ? { pressed: false, value } : b));
      return { ...p, buttons };
    };
    let pads = [trigger(0.3)];
    const reader = new GamepadReader(() => pads);
    expect(reader.read()).toBe(false);
    pads = [trigger(0.7)];
    expect(reader.read()).toBe(true);
    expect(reader.pressed(PAD_BUTTON.rightTrigger)).toBe(true);
  });

  it('reads the left stick after the dead zone, and a resting stick as no use', () => {
    let pads = [pad([], [0.1, 0.05])];
    const reader = new GamepadReader(() => pads, 0.2);
    expect(reader.read()).toBe(false);
    expect(reader.pad).toBeNull();
    pads = [pad([], [-1, 0])];
    expect(reader.read()).toBe(true);
    expect(reader.leftStick({ x: 0, y: 0 })).toEqual({ x: -1, y: 0 });
  });

  it('follows the pad used last, and lets go of one that disconnects', () => {
    let pads: (PadLike | null)[] = [pad(), pad()];
    const reader = new GamepadReader(() => pads);
    reader.read();
    pads = [pad(), pad([PAD_BUTTON.bottom])];
    reader.read();
    expect(reader.pad).toBe(pads[1]);
    pads = [pad([PAD_BUTTON.top]), pad([PAD_BUTTON.bottom])];
    reader.read();
    expect(reader.pad).toBe(pads[0]);
    expect(reader.pressed(PAD_BUTTON.top)).toBe(true);
    pads = [null, pad([PAD_BUTTON.bottom])];
    reader.read();
    expect(reader.pad).toBeNull();
    expect(reader.down(PAD_BUTTON.bottom)).toBe(false);
  });

  it("doesn't count a button held while switching pads as pressed again", () => {
    let pads = [pad([PAD_BUTTON.left]), pad()];
    const reader = new GamepadReader(() => pads);
    reader.read();
    pads = [pad([PAD_BUTTON.left]), pad([PAD_BUTTON.bottom])];
    reader.read();
    pads = [pad([PAD_BUTTON.left, PAD_BUTTON.top]), pad([PAD_BUTTON.bottom])];
    reader.read();
    expect(reader.pad).toBe(pads[0]);
    expect(reader.pressed(PAD_BUTTON.left)).toBe(false);
    expect(reader.pressed(PAD_BUTTON.top)).toBe(true);
  });
});

describe('rumble', () => {
  it('plays a dual rumble in milliseconds with strengths kept between 0 and 1', () => {
    const playEffect = vi.fn(() => Promise.resolve());
    rumble(pad([], [0, 0], { playEffect }), 1.5, -1, 0.12);
    expect(playEffect).toHaveBeenCalledWith('dual-rumble', { duration: 120, strongMagnitude: 1, weakMagnitude: 0 });
  });

  it('does nothing on a pad without rumble, and ignores a rumble the browser refuses', async () => {
    expect(() => rumble(pad(), 1, 1, 0.1)).not.toThrow();
    const playEffect = vi.fn(() => Promise.reject(new Error('not allowed')));
    rumble(pad([], [0, 0], { playEffect }), 1, 1, 0.1);
    await Promise.resolve();
    expect(playEffect).toHaveBeenCalled();
  });
});
