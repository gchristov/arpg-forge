import * as THREE from 'three';

const POOL_SIZE = 32;

/** A puff grows from the first radius to the second, in tiles, over its life, fading from `opacity` to nothing. */
export interface SmokeLook {
  colour: number;
  size: [number, number];
  opacity: number;
}

interface Puff {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Puffs of smoke rising and drifting, such as from a chimney, drawn from a pool made up front. */
export class SmokePuffs {
  private readonly puffs: Puff[] = [];

  /** `world` is what they're drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, private readonly look: SmokeLook) {
    const geometry = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      mesh.visible = false;
      world.add(mesh);
      this.puffs.push({ mesh, age: 0, life: 0, vx: 0, vy: 0, vz: 0 });
    }
  }

  /** A puff rising from a point `height` tiles up, drifting with the given velocity in tiles a second, for `seconds`. */
  puff(x: number, y: number, height: number, vx: number, vy: number, vz: number, seconds: number): void {
    const p = this.puffs.find((candidate) => candidate.age >= candidate.life) ?? this.puffs[0]!;
    p.age = 0;
    p.life = seconds;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.mesh.position.set(x, height, y);
    p.mesh.material.color.set(this.look.colour);
    p.mesh.visible = true;
  }

  update(frameSeconds: number): void {
    const { size, opacity } = this.look;
    for (const p of this.puffs) {
      if (p.age >= p.life) continue;
      p.age += frameSeconds;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const k = p.age / p.life;
      p.mesh.position.x += p.vx * frameSeconds;
      p.mesh.position.z += p.vy * frameSeconds;
      p.mesh.position.y += p.vz * frameSeconds;
      p.mesh.scale.setScalar(size[0] + (size[1] - size[0]) * k);
      p.mesh.material.opacity = opacity * (1 - k);
    }
  }

  /** Shows or hides every puff at once, so their shaders compile with a level's. */
  setAllVisible(visible: boolean): void {
    for (const p of this.puffs) p.mesh.visible = visible;
  }
}
