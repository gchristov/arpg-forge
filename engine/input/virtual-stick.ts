import type { Press, PressClaim } from './pointer';

export interface StickSettings {
  /** How far from where the press started, in screen pixels, the stick is pushed all the way. */
  radius: number;
  /** The share of `radius` near the middle that counts as not pushed at all, so a resting thumb doesn't creep. */
  deadZone: number;
  /** A press that moves less than this, in screen pixels, before it ends stays a tap. */
  tapSlop: number;
  /** Which presses the stick takes, as `PointerEvent.pointerType` values such as "touch". */
  pointerTypes: readonly string[];
  /** Whether a press starting at this screen point is the stick's. */
  area(x: number, y: number): boolean;
  /**
   * Where the stick stays, on screen, for one that never moves: pushes are measured from here rather than from where the
   * press landed, and its base isn't placed. Without it, the stick appears where a press lands.
   */
  origin?(): { x: number; y: number };
}

/** The game's elements for the stick: its base, placed where the press started, and its knob, moved as it's pushed. */
export interface StickView {
  base: HTMLElement;
  knob: HTMLElement;
}

/**
 * An on-screen stick that appears where a press lands in its area and is pushed by dragging from there, or, given an
 * `origin`, stays put there and is pushed from it. It reports a
 * direction in screen space (x to the right, y down) up to length 1. A press that doesn't move past `tapSlop` is handed
 * back as a tap when it ends, so its area can still be tapped. Given a view, it adds `active` to the base while pushed,
 * places the base with `left` and `top` and the knob with `transform`, and clears them again when let go, so the
 * game's stylesheet decides how it looks and where it rests.
 */
export class VirtualStick implements PressClaim {
  private pressId: number | null = null;
  private startX = 0;
  private startY = 0;
  private dragging = false;
  private pushX = 0;
  private pushY = 0;

  constructor(private readonly settings: StickSettings, private readonly view?: StickView) {}

  /** Whether the stick is being pushed: pressed and dragged past `tapSlop`. */
  get active(): boolean {
    return this.dragging;
  }

  /** How far right it's pushed, from -1 to 1, after the dead zone. */
  get x(): number {
    return this.pushX;
  }

  /** How far down it's pushed, from -1 to 1, after the dead zone. */
  get y(): number {
    return this.pushY;
  }

  claims(id: number, press: Press): boolean {
    const { pointerTypes, area } = this.settings;
    if (this.pressId !== null || !pointerTypes.includes(press.pointerType) || !area(press.x, press.y)) return false;
    this.pressId = id;
    const origin = this.settings.origin?.();
    this.startX = origin ? origin.x : press.x;
    this.startY = origin ? origin.y : press.y;
    return true;
  }

  move(id: number, x: number, y: number): void {
    if (id !== this.pressId) return;
    const { radius, deadZone, tapSlop } = this.settings;
    const dx = x - this.startX;
    const dy = y - this.startY;
    const distance = Math.hypot(dx, dy);
    if (!this.dragging && distance < tapSlop) return;
    if (!this.dragging) this.show();
    this.dragging = true;
    const reach = Math.min(distance, radius);
    const pushed = distance === 0 ? 0 : Math.max(0, (reach / radius - deadZone) / (1 - deadZone));
    this.pushX = distance === 0 ? 0 : (dx / distance) * pushed;
    this.pushY = distance === 0 ? 0 : (dy / distance) * pushed;
    if (this.view) this.view.knob.style.transform = `translate(${(dx / (distance || 1)) * reach}px, ${(dy / (distance || 1)) * reach}px)`;
  }

  release(id: number): boolean {
    if (id !== this.pressId) return false;
    const tap = !this.dragging;
    this.pressId = null;
    this.dragging = false;
    this.pushX = 0;
    this.pushY = 0;
    this.hide();
    return tap;
  }

  private show(): void {
    if (!this.view) return;
    const { base } = this.view;
    if (!this.settings.origin) {
      base.style.left = `${this.startX}px`;
      base.style.top = `${this.startY}px`;
    }
    base.classList.add('active');
  }

  private hide(): void {
    if (!this.view) return;
    const { base, knob } = this.view;
    base.style.removeProperty('left');
    base.style.removeProperty('top');
    knob.style.removeProperty('transform');
    base.classList.remove('active');
  }
}
