import type { Vec2 } from '../../../engine/core/math';

/** How dragging from a power's button aims it, in screen pixels. */
export interface AimDrag {
  /** A drag this long aims as far as the power reaches. */
  radius(): number;
  /** A press that moves less than this is a tap, which casts at the nearest machine. */
  slop: number;
}

/**
 * The push of a drag (`dx` right, `dy` down, from where the press landed) as a stick's: its way on screen and how far
 * it aims, as a share of the power's reach up to 1, or null for a drag still within `slop`. Writes into `out`.
 */
export function dragPush(dx: number, dy: number, drag: { radius: number; slop: number }, out: Vec2): Vec2 | null {
  const length = Math.hypot(dx, dy);
  if (length <= drag.slop) return null;
  const share = Math.min(1, length / drag.radius);
  out.x = (dx / length) * share;
  out.y = (dy / length) * share;
  return out;
}

/** What aiming a power from its button does. */
export interface AimHooks {
  /** The drag has moved: `push` is where it aims, or null while it's still a tap. */
  aim(push: Vec2 | null): void;
  /** The press is let go: cast where `push` aims, or at the nearest machine for a tap (null). */
  cast(push: Vec2 | null): void;
  /** The press was taken away, such as by the system, without casting. */
  cancel(): void;
}

/**
 * Aiming a power by dragging from its button, as a skill in Diablo Immortal: a tap casts at the nearest machine, and a
 * drag aims it the way and as far as it's dragged, casting where it's let go. The press never reaches the world.
 */
export class SkillAim {
  private readonly start = { x: 0, y: 0 };
  private readonly push = { x: 0, y: 0 };
  private pointer: number | null = null;
  private aimed: Vec2 | null = null;

  constructor(button: HTMLElement, private readonly drag: AimDrag, private readonly hooks: AimHooks) {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.pointer !== null) return;
      this.pointer = e.pointerId;
      this.start.x = e.clientX;
      this.start.y = e.clientY;
      this.aimed = null;
      try {
        button.setPointerCapture(e.pointerId);
      } catch {
        // Capture can fail for synthetic events; the press still ends on the button.
      }
    });
    button.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointer) return;
      this.aimed = dragPush(e.clientX - this.start.x, e.clientY - this.start.y, { radius: this.drag.radius(), slop: this.drag.slop }, this.push);
      this.hooks.aim(this.aimed);
    });
    button.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.pointer) return;
      this.pointer = null;
      this.hooks.cast(this.aimed);
    });
    button.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== this.pointer) return;
      this.pointer = null;
      this.hooks.cancel();
    });
  }

  /** Whether a drag is aiming now. */
  get aiming(): boolean {
    return this.pointer !== null && this.aimed !== null;
  }

  /** Where the drag aims now, or null. */
  get aimedPush(): Vec2 | null {
    return this.pointer !== null ? this.aimed : null;
  }
}
