import * as THREE from 'three';
import type { Vec2 } from '../../../engine/core/math';

/** Drawn after the level, so floor models laid over the ground don't hide it. */
const DRAW_ORDER = 5;

/** Ground directions up the screen (away from the camera) and to its right. */
const UP = { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };
const RIGHT = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };

/** A chevron flat on the ground beside the viewer, pointing the way to a goal. */
export interface GoalArrowLook {
  colour: number;
  /** How far it lies from the middle of the viewer's body on screen, in tiles at zoom 1, and its length in tiles. */
  ring: number;
  length: number;
  /** How far each of its arms spreads to the side, and how far behind its middle the notch in its back sits, as shares of half its length. */
  chevron: { spread: number; notch: number };
  /** It breathes between these opacities, this many times a second. */
  opacity: [number, number];
  pulsesPerSecond: number;
  /** How quickly it swings round to a new heading: most of the way in about this many seconds. */
  turnSeconds: number;
}

/**
 * Where on the ground, from the viewer's feet, the arrow lies for a heading: on a circle `ring` tiles round the middle
 * of a body `height` tall as a camera `elevation` radians above the ground sees it, so it sits as far from the viewer
 * whichever way it points, never under them.
 */
export function ringOffset(heading: number, ring: number, height: number, elevation: number, out: Vec2): Vec2 {
  const upSquash = Math.sin(elevation);
  const right = Math.cos(heading) * RIGHT.x + Math.sin(heading) * RIGHT.y;
  const up = (Math.cos(heading) * UP.x + Math.sin(heading) * UP.y) * upSquash;
  const length = Math.hypot(right, up);
  const screenRight = (ring * right) / length;
  const screenUp = (height / 2) * Math.cos(elevation) + (ring * up) / length;
  const groundUp = screenUp / upSquash;
  out.x = screenRight * RIGHT.x + groundUp * UP.x;
  out.y = screenRight * RIGHT.y + groundUp * UP.y;
  return out;
}

/** A chevron flat on the ground beside the viewer, pointing the way to a goal. */
export class GoalArrow {
  private readonly mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private heading = 0;
  private readonly offset = { x: 0, y: 0 };

  /**
   * `world` is what it's drawn in, such as the game's renderer, under a camera `elevation()` radians above the ground,
   * read each time it's shown so it follows the camera as it changes.
   */
  constructor(world: { add(object: THREE.Object3D): void }, private readonly look: GoalArrowLook, private readonly elevation: () => number) {
    const half = look.length / 2;
    const { spread, notch } = look.chevron;
    const shape = new THREE.Shape()
      .moveTo(half, 0)
      .lineTo(-half, half * spread)
      .lineTo(-half * notch, 0)
      .lineTo(-half, -half * spread)
      .closePath();
    this.mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
      // Over everything, as it lies by the viewer, who is always in view: floor plates stand higher than the ground.
      new THREE.MeshBasicMaterial({ color: look.colour, transparent: true, depthWrite: false, depthTest: false }),
    );
    this.mesh.renderOrder = DRAW_ORDER;
    this.mesh.visible = false;
    world.add(this.mesh);
  }

  /**
   * Lays the arrow round the viewer at `x`, `y`, a body `height` tall, swinging round towards `dirX`, `dirY` (at once if
   * it was hidden); `seconds` drives its pulse.
   */
  show(x: number, y: number, height: number, dirX: number, dirY: number, seconds: number, frameSeconds: number): void {
    if (Math.hypot(dirX, dirY) < 1e-6) return this.hide();
    const target = Math.atan2(dirY, dirX);
    if (!this.mesh.visible) this.heading = target;
    else {
      const turn = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
      this.heading += turn * (1 - Math.exp(-frameSeconds / this.look.turnSeconds));
    }
    const offset = ringOffset(this.heading, this.look.ring, height, this.elevation(), this.offset);
    this.mesh.position.set(x + offset.x, 0.04, y + offset.y);
    this.mesh.rotation.y = -this.heading;
    const pulse = 0.5 + 0.5 * Math.sin(seconds * this.look.pulsesPerSecond * Math.PI * 2);
    const [faint, bright] = this.look.opacity;
    this.mesh.material.opacity = faint + (bright - faint) * pulse;
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }
}
