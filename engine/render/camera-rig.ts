import * as THREE from 'three';
import type { Lens } from './camera-lens';
import type { CameraLook } from './look';
import { ShakeClock } from './shake-clock';

/**
 * Where the camera stands each frame, by the game's camera look: easing after a point on the ground, which it frames
 * below the middle of the screen, and shaken when the game asks.
 */
export class CameraRig {
  /** The point on the ground the camera looks at. */
  readonly target = new THREE.Vector3();
  private shakeAmount = 0;
  /** The shake's current offset across and up the screen, each from -1 to 1 of its reach. */
  private readonly shakeOffset = { x: 0, y: 0 };
  private readonly shakeClock: ShakeClock;
  private readonly up = new THREE.Vector3();
  /** A kick under way: how far along the ground what's shown is pushed, and its seconds left of `seconds`. */
  private readonly kickBy = { x: 0, y: 0, left: 0, seconds: 0 };
  /** A push-in under way: how much nearer what's shown is drawn, and its seconds left of `seconds`. */
  private readonly punch = { amount: 0, left: 0, seconds: 0 };
  /** The lens's own zoom the push-in scales, and the zoom the rig last gave the lens, to tell when it's set anew. */
  private readonly lensZoom = { base: 1, given: NaN };

  constructor(
    private readonly look: CameraLook,
    /** From where the camera looks towards where it stands. */
    private readonly viewDirection: THREE.Vector3,
  ) {
    this.shakeClock = new ShakeClock(look.shake.rate);
  }

  /** Moves the target towards a point, easing in; `snap` jumps straight there, for example on entering a level. */
  follow(x: number, y: number, frameSeconds: number, snap = false): void {
    const k = snap ? 1 : 1 - Math.exp(-frameSeconds * this.look.follow);
    this.target.x += (x - this.target.x) * k;
    this.target.z += (y - this.target.z) * k;
  }

  /** Shakes the view, 1 at full strength; a weaker shake doesn't cut short a stronger one. */
  shake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  /**
   * Pushes what's shown `tiles` along (`dx`, `dy`) on the ground at once, easing back over `seconds`, such as with a
   * blow; a new kick takes over from one under way.
   */
  kick(dx: number, dy: number, tiles: number, seconds: number): void {
    const length = Math.hypot(dx, dy) || 1;
    this.kickBy.x = (dx / length) * tiles;
    this.kickBy.y = (dy / length) * tiles;
    this.kickBy.left = this.kickBy.seconds = seconds;
  }

  /**
   * Draws what's shown `amount` bigger (0.05 is 5%) at once, easing back over `seconds`, as the kick does, such as with
   * something heavy landing; a new push-in takes over from one under way.
   */
  punchIn(amount: number, seconds: number): void {
    this.punch.amount = amount;
    this.punch.left = this.punch.seconds = seconds;
  }

  /**
   * Stands `camera` `distance` back from the target, with `pixelsPerUnit` screen pixels to a world unit, pushes it in
   * and shakes it.
   */
  place(camera: Lens, distance: number, pixelsPerUnit: number, frameSeconds: number): void {
    camera.position.copy(this.target).addScaledVector(this.viewDirection, distance);
    camera.lookAt(this.target);
    camera.updateMatrixWorld();
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(this.up, this.look.screenOffset / pixelsPerUnit);
    this.placeKick(camera, frameSeconds);
    this.zoomPunch(camera, frameSeconds);
    camera.updateMatrixWorld();
    if (this.shakeAmount <= 0) {
      this.shakeClock.reset();
      return;
    }
    if (this.shakeClock.tick(frameSeconds)) {
      this.shakeOffset.x = Math.random() * 2 - 1;
      this.shakeOffset.y = Math.random() * 2 - 1;
    }
    const reach = (this.shakeAmount * this.look.shake.pixels) / pixelsPerUnit;
    camera.position.x += this.shakeOffset.x * reach;
    camera.position.y += this.shakeOffset.y * reach;
    camera.updateMatrixWorld();
    this.shakeAmount = Math.max(0, this.shakeAmount - frameSeconds * this.look.shake.decay);
  }

  /**
   * Zooms the lens in by the push-in, easing back as it runs out, and back to the lens's own zoom once it's over. The
   * rig owns only the push-in's factor: whatever zoom the lens is given between frames, other than the rig's own, is
   * taken as its own zoom, which the push-in multiplies.
   */
  private zoomPunch(camera: Lens, frameSeconds: number): void {
    const punch = this.punch;
    const lens = this.lensZoom;
    if (camera.zoom !== lens.given) lens.base = camera.zoom;
    const factor = punch.left > 0 ? 1 + punch.amount * (punch.left / punch.seconds) ** 2 : 1;
    if (punch.left > 0) punch.left -= frameSeconds;
    const zoom = lens.base * factor;
    lens.given = zoom;
    if (camera.zoom === zoom) return;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }

  /** Moves the camera against the kick, so what's shown moves with it, easing back as it runs out. */
  private placeKick(camera: THREE.Camera, frameSeconds: number): void {
    const kick = this.kickBy;
    if (kick.left <= 0) return;
    const share = (kick.left / kick.seconds) ** 2;
    camera.position.x -= kick.x * share;
    camera.position.z -= kick.y * share;
    kick.left -= frameSeconds;
  }
}
