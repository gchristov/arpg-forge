import { pinchStep, wheelZoom, type ScreenPoint } from './gestures';

/** What a drag, a pinch or a wheel on the bench does. */
export interface TurntableMoves {
  /** A drag of (`dx`, `dy`) pixels: across turns the subject, up and down tilts the camera. */
  turn(dx: number, dy: number): void;
  /** A drag that moves what's shown along with it. */
  pan(dx: number, dy: number): void;
  /** Zooms in by `factor`, above 1 closer. */
  zoom(factor: number): void;
}

/**
 * Mouse and touch on the bench's canvas: with a mouse, dragging turns and tilts, a right drag or a shift drag pans, the
 * wheel zooms; on touch, one finger turns and tilts, two pinch to zoom and move together to pan.
 */
export class TurntableInput {
  private readonly pointers = new Map<number, ScreenPoint>();
  private panning = false;

  constructor(canvas: HTMLCanvasElement, private readonly moves: TurntableMoves) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.panning = e.button === 2 || e.button === 1 || e.shiftKey;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // A pointer already gone, or one made by a script, can't be captured; the drag still works over the canvas.
      }
    });
    canvas.addEventListener('pointermove', (e) => this.move(e));
    const lift = (e: PointerEvent): void => {
      this.pointers.delete(e.pointerId);
    };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      moves.zoom(wheelZoom(e.deltaY));
    }, { passive: false });
  }

  private move(e: PointerEvent): void {
    const was = this.pointers.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    if (this.pointers.size >= 2) {
      const [first, second] = [...this.pointers.entries()];
      const before = [first![1], second![1]] as const;
      this.pointers.set(e.pointerId, now);
      const after = [this.pointers.get(first![0])!, this.pointers.get(second![0])!] as const;
      const { scale, dx, dy } = pinchStep(before, after);
      this.moves.zoom(scale);
      this.moves.pan(dx, dy);
      return;
    }
    this.pointers.set(e.pointerId, now);
    const dx = now.x - was.x;
    const dy = now.y - was.y;
    if (this.panning) this.moves.pan(dx, dy);
    else this.moves.turn(dx, dy);
  }
}
