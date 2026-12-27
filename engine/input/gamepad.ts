import type { Vec2 } from '../core/math';

/** What the reader needs of a browser `Gamepad`, so tests can hand it plain objects. */
export interface PadLike {
  readonly connected: boolean;
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
  readonly axes: readonly number[];
  readonly vibrationActuator?: RumbleMotors | null;
}

/** A pad's rumble motors, as browsers offer them; missing on pads and browsers without rumble. */
export interface RumbleMotors {
  playEffect(type: 'dual-rumble', params: { duration: number; strongMagnitude: number; weakMagnitude: number }): Promise<unknown>;
  reset?(): Promise<unknown>;
}

/**
 * Buttons by where they sit on a pad in the browser's "standard" layout, the same on every pad it knows: `bottom` is
 * Cross on a PlayStation pad and A on an Xbox pad, `left` Square and X, and so on.
 */
export const PAD_BUTTON = {
  bottom: 0, right: 1, left: 2, top: 3,
  leftBumper: 4, rightBumper: 5, leftTrigger: 6, rightTrigger: 7,
  select: 8, start: 9, leftStickPress: 10, rightStickPress: 11,
  up: 12, down: 13, leftArrow: 14, rightArrow: 15,
} as const;

export type PadButton = (typeof PAD_BUTTON)[keyof typeof PAD_BUTTON];

/**
 * A stick's push (`x` right, `y` down, as the axes report it) with the share `deadZone` round the middle counting as not
 * pushed, so a resting or worn stick doesn't creep, and the rest stretched to reach 1. Writes into `out`.
 */
export function stickPush(x: number, y: number, deadZone: number, out: Vec2): Vec2 {
  const length = Math.hypot(x, y);
  const pushed = length <= deadZone ? 0 : Math.min(1, (length - deadZone) / (1 - deadZone));
  out.x = pushed === 0 ? 0 : (x / length) * pushed;
  out.y = pushed === 0 ? 0 : (y / length) * pushed;
  return out;
}

/** A button counts as down once pressed, or for an analog trigger once past halfway. */
const isDown = (button: { pressed: boolean; value: number } | undefined): boolean =>
  button !== undefined && (button.pressed || button.value > 0.5);

/**
 * Reads the pad the player uses, once a frame from `pads` (the browser's `navigator.getGamepads()`): its left stick
 * after the dead zone, which buttons are down, and which went down since the last read. With several pads connected
 * it follows the one used last. Browsers only show a page a pad once one of its buttons is pressed while the page has
 * focus.
 */
export class GamepadReader {
  private followed = -1;
  /** What was down on each pad at the last read, by its index, to tell new presses. */
  private readonly downAtLastRead = new Map<number, boolean[]>();
  /** What was down on the pad followed just before the last read, for `pressed`. */
  private readonly downBefore: boolean[] = [];
  private pads: readonly (PadLike | null)[] = [];
  private readonly push: Vec2 = { x: 0, y: 0 };

  constructor(private readonly connectedPads: () => readonly (PadLike | null)[], private readonly deadZone = 0.2) {}

  /** Reads the pads; true if the player used one since the last read, by pushing its stick or pressing a button. */
  read(): boolean {
    this.pads = this.connectedPads();
    let used = false;
    for (let index = 0; index < this.pads.length; index++) {
      const pad = this.pads[index];
      if (!pad?.connected) continue;
      const before = this.downAtLastRead.get(index);
      const pressedAny = pad.buttons.some((b, i) => isDown(b) && !before?.[i]);
      const pushed = stickPush(pad.axes[0] ?? 0, pad.axes[1] ?? 0, this.deadZone, this.push);
      if (pressedAny || pushed.x !== 0 || pushed.y !== 0) {
        used = true;
        this.followed = index;
      }
    }
    if (!this.pads[this.followed]?.connected) this.followed = -1;
    this.downBefore.length = 0;
    this.downBefore.push(...(this.downAtLastRead.get(this.followed) ?? []));
    for (let index = 0; index < this.pads.length; index++) this.rememberDown(index);
    return used;
  }

  private rememberDown(index: number): void {
    const pad = this.pads[index];
    if (!pad?.connected) {
      this.downAtLastRead.delete(index);
      return;
    }
    const down = this.downAtLastRead.get(index) ?? [];
    down.length = pad.buttons.length;
    for (let i = 0; i < pad.buttons.length; i++) down[i] = isDown(pad.buttons[i]);
    this.downAtLastRead.set(index, down);
  }

  /** The pad followed, or null when none is in use. */
  get pad(): PadLike | null {
    return this.pads[this.followed] ?? null;
  }

  /** Whether `button` is held down on the pad followed. */
  down(button: PadButton): boolean {
    return isDown(this.pad?.buttons[button]);
  }

  /** Whether `button` went down on the pad followed at the last read. */
  pressed(button: PadButton): boolean {
    return this.down(button) && !this.downBefore[button];
  }

  /** The pad followed's left stick after the dead zone, or (0, 0). Writes into `out`. */
  leftStick(out: Vec2): Vec2 {
    const axes = this.pad?.axes;
    return stickPush(axes?.[0] ?? 0, axes?.[1] ?? 0, this.deadZone, out);
  }
}

/**
 * Rumbles `pad` for `seconds`, its strong (low, heavy) and weak (high, buzzing) motors from 0 to 1, replacing any rumble
 * under way. Best effort: pads and browsers without rumble stay still, and nothing waits on it.
 */
export function rumble(pad: PadLike, strong: number, weak: number, seconds: number): void {
  pad.vibrationActuator
    ?.playEffect('dual-rumble', {
      duration: Math.round(seconds * 1000),
      strongMagnitude: Math.min(1, Math.max(0, strong)),
      weakMagnitude: Math.min(1, Math.max(0, weak)),
    })
    .catch(() => {});
}

/** Stops `pad` rumbling, where it can. */
export function stopRumble(pad: PadLike): void {
  pad.vibrationActuator?.reset?.().catch(() => {});
}
