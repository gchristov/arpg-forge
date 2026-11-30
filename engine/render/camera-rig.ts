import * as THREE from 'three';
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

  /** Stands `camera` `distance` back from the target, with `pixelsPerUnit` screen pixels to a world unit, and shakes it. */
  place(camera: THREE.Camera, distance: number, pixelsPerUnit: number, frameSeconds: number): void {
    camera.position.copy(this.target).addScaledVector(this.viewDirection, distance);
    camera.lookAt(this.target);
    camera.updateMatrixWorld();
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(this.up, this.look.screenOffset / pixelsPerUnit);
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
}
