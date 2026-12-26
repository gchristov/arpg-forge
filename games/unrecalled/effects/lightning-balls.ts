import * as THREE from 'three';
import { energyShell } from './energy-domes';

interface Ball {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  seed: number;
}

/**
 * Balls of lightning: each a small shell of the energy domes' (`energy-domes.ts`), its veins crackling over it, made up
 * front. Filled afresh each frame: `begin`, `add` each ball, then `end`.
 */
export class LightningBalls {
  private readonly balls: Ball[] = [];
  private count = 0;
  private time = 0;

  /** `world` is what they're drawn in, such as the game's renderer; at most `capacity` show at once. */
  constructor(world: { add(object: THREE.Object3D): void }, colour: number, capacity: number) {
    const sphere = new THREE.SphereGeometry(1, 20, 14);
    for (let i = 0; i < capacity; i++) {
      const mesh = new THREE.Mesh(sphere, energyShell());
      mesh.material.uniforms.colour!.value.set(colour);
      mesh.visible = false;
      world.add(mesh);
      this.balls.push({ mesh, seed: i * 17.3 });
    }
  }

  begin(frameSeconds: number): void {
    this.time += frameSeconds;
    this.count = 0;
  }

  /**
   * A ball `size` tiles across at (`x`, `y`), `h` tiles up, `intensity` times as bright as a dome, its veins turned
   * `turn` radians round upright.
   */
  add(x: number, y: number, h: number, size: number, intensity: number, turn = 0): void {
    const ball = this.balls[this.count];
    if (!ball) return;
    this.count++;
    const { mesh } = ball;
    mesh.position.set(x, h, y);
    mesh.scale.setScalar(size / 2);
    mesh.rotation.y = turn;
    mesh.material.uniforms.time!.value = this.time;
    mesh.material.uniforms.seed!.value = ball.seed;
    mesh.material.uniforms.intensity!.value = intensity;
    mesh.visible = true;
  }

  end(): void {
    for (let i = this.count; i < this.balls.length; i++) this.balls[i]!.mesh.visible = false;
  }
}
