import * as THREE from 'three';

const POOL_SIZE = 24;

/** A circle on the ground, such as a warning of where something will land, this see-through (0 to 1). */
export interface GroundCircleView {
  x: number;
  y: number;
  radius: number;
  opacity: number;
}

/** Circles flat on the ground in one colour, drawn from a pool made up front. */
export class GroundCircles {
  private readonly circles: Array<THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>> = [];

  /** `world` is what they're drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, colour: number) {
    const geometry = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    for (let i = 0; i < POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: colour, transparent: true, depthWrite: false }));
      mesh.visible = false;
      world.add(mesh);
      this.circles.push(mesh);
    }
  }

  show(circles: readonly GroundCircleView[]): void {
    for (let i = 0; i < this.circles.length; i++) {
      const circle = this.circles[i]!;
      const c = circles[i];
      circle.visible = Boolean(c);
      if (!c) continue;
      circle.position.set(c.x, 0.03, c.y);
      circle.scale.setScalar(c.radius);
      circle.material.opacity = c.opacity;
    }
  }

  /** Shows or hides every circle at once, so their shaders compile with a level's. */
  setAllVisible(visible: boolean): void {
    for (const circle of this.circles) circle.visible = visible;
  }
}
