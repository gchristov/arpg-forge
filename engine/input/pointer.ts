/** A press as it starts: where, and what made it (`PointerEvent.pointerType`: "mouse", "touch" or "pen"). */
export interface Press {
  x: number;
  y: number;
  pointerType: string;
}

/**
 * Something on screen that may take presses for itself, such as an on-screen stick. A press it takes never becomes a
 * tap or a held pointer, unless it hands the press back as a tap when it ends.
 */
export interface PressClaim {
  /** Whether to take this press; it's offered every press as it starts. */
  claims(id: number, press: Press): boolean;
  move(id: number, x: number, y: number): void;
  /** The press is over; true hands it back as a tap where it started. */
  release(id: number): boolean;
}

/**
 * Tracks one primary pointer (finger or mouse) on an element. Taps are queued until read; while held, the
 * latest position is available so the game can keep re-targeting. Presses a claim takes go to it instead.
 */
export class PointerInput {
  private readonly taps: Array<{ x: number; y: number }> = [];
  private pointerId: number | null = null;
  private heldX = 0;
  private heldY = 0;
  private readonly claims: PressClaim[] = [];
  /** Presses a claim has taken, with where each started. */
  private readonly claimed = new Map<number, { claim: PressClaim; x: number; y: number }>();

  constructor(element: HTMLElement) {
    element.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        element.setPointerCapture(e.pointerId);
      } catch {
        // Capture can fail for synthetic events; holding still works without it.
      }
      const press = { x: e.clientX, y: e.clientY, pointerType: e.pointerType };
      const claim = this.claims.find((c) => c.claims(e.pointerId, press));
      if (claim) {
        this.claimed.set(e.pointerId, { claim, x: e.clientX, y: e.clientY });
        return;
      }
      this.pointerId = e.pointerId;
      this.heldX = e.clientX;
      this.heldY = e.clientY;
      this.taps.push({ x: e.clientX, y: e.clientY });
    });
    element.addEventListener('pointermove', (e) => {
      this.claimed.get(e.pointerId)?.claim.move(e.pointerId, e.clientX, e.clientY);
      if (e.pointerId !== this.pointerId) return;
      this.heldX = e.clientX;
      this.heldY = e.clientY;
    });
    const release = (e: PointerEvent): void => {
      const taken = this.claimed.get(e.pointerId);
      if (taken) {
        this.claimed.delete(e.pointerId);
        if (taken.claim.release(e.pointerId) && e.type === 'pointerup') this.taps.push({ x: taken.x, y: taken.y });
      }
      if (e.pointerId === this.pointerId) this.pointerId = null;
    };
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Offers every press from now on to `claim` first, after any claims added before it. */
  addClaim(claim: PressClaim): void {
    this.claims.push(claim);
  }

  /** Taps since the last call, oldest first. */
  takeTaps(): Array<{ x: number; y: number }> {
    return this.taps.splice(0);
  }

  /** The held pointer's screen position, or null when nothing is held. */
  held(): { x: number; y: number } | null {
    return this.pointerId === null ? null : { x: this.heldX, y: this.heldY };
  }
}
