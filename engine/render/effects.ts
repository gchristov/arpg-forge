import * as THREE from 'three';
import type { EffectsLook, ProjectileLook } from './look';

const POOL_SIZE = 24;

export interface ProjectileView {
  kind: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
}

interface Decal {
  mesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshLambertMaterial>;
  age: number;
  life: number;
}

const DECAL_POOL = 48;
/**
 * Marks and spills on the ground are drawn before every other see-through thing, so glows, beams and flying shots
 * above them always show over them.
 */
export const GROUND_MARK_ORDER = -1;

interface Flash {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  radius: number;
}

/**
 * Projectiles, flashes and marks on the ground, drawn from pools of meshes made up front, so nothing is created during
 * play.
 */
export class Effects {
  /** Each kind of projectile's pool, by the kind's name in the game's look. */
  private readonly projectiles = new Map<string, THREE.Mesh[]>();
  private readonly projectilesUsed = new Map<string, number>();
  private readonly flashes: Flash[] = [];
  private readonly decals: Decal[] = [];

  /** `lit` makes a material take the light falling on it, for the marks on the ground. */
  constructor(
    scene: THREE.Scene,
    private readonly look: EffectsLook,
    lit: (material: THREE.Material) => void,
  ) {
    const projectileKinds = Object.entries(look.projectiles).map(([kind, projectile]) => {
      const pool: THREE.Mesh[] = [];
      this.projectiles.set(kind, pool);
      return { pool, geometry: projectileGeometry(projectile), material: new THREE.MeshBasicMaterial({ color: projectile.colour }) };
    });
    const decalGeometry = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    const flashGeometry = new THREE.SphereGeometry(1, 16, 10);
    for (let i = 0; i < DECAL_POOL; i++) {
      const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
      lit(material);
      const mesh = hidden(scene, new THREE.Mesh(decalGeometry, material));
      mesh.renderOrder = GROUND_MARK_ORDER;
      this.decals.push({ mesh, age: 0, life: 0 });
    }
    for (let i = 0; i < POOL_SIZE; i++) {
      for (const { pool, geometry, material } of projectileKinds) pool.push(hidden(scene, new THREE.Mesh(geometry, material)));
      this.flashes.push({
        mesh: hidden(scene, new THREE.Mesh(flashGeometry, new THREE.MeshBasicMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }))),
        age: 0, life: 0, radius: 0,
      });
    }
  }

  showProjectiles(projectiles: readonly ProjectileView[], alpha: number): void {
    const used = this.projectilesUsed;
    used.clear();
    for (const p of projectiles) {
      const n = used.get(p.kind) ?? 0;
      const mesh = this.projectiles.get(p.kind)?.[n];
      if (!mesh) continue;
      used.set(p.kind, n + 1);
      mesh.visible = true;
      mesh.position.set(p.prevX + (p.x - p.prevX) * alpha, this.look.projectiles[p.kind]!.height, p.prevY + (p.y - p.prevY) * alpha);
      mesh.rotation.y = Math.atan2(p.vx, p.vy);
    }
    for (const [kind, pool] of this.projectiles) {
      for (let i = used.get(kind) ?? 0; i < POOL_SIZE; i++) pool[i]!.visible = false;
    }
  }

  flash(x: number, y: number, radius: number, colour: number, seconds: number): void {
    const f = this.flashes.find((candidate) => candidate.age >= candidate.life) ?? this.flashes[0]!;
    f.age = 0;
    f.life = seconds;
    f.radius = radius;
    f.mesh.material.color.set(colour);
    f.mesh.position.set(x, this.look.flash.height, y);
    f.mesh.visible = true;
  }

  /** A mark on the ground, such as blood or a scorch, that lasts `seconds`. */
  decal(x: number, y: number, radius: number, colour: number, opacity: number, seconds: number): void {
    const d = this.decals.find((candidate) => candidate.age >= candidate.life) ?? this.decals[0]!;
    d.age = 0;
    d.life = seconds;
    d.mesh.position.set(x, 0.01, y);
    d.mesh.scale.setScalar(radius);
    d.mesh.material.color.set(colour);
    d.mesh.material.userData.opacity = opacity;
    d.mesh.material.opacity = opacity;
    d.mesh.visible = true;
  }

  /** Removes every mark, for example when a different level is shown. */
  clearDecals(): void {
    for (const d of this.decals) {
      d.age = d.life;
      d.mesh.visible = false;
    }
  }

  /** Shows or hides every pooled mesh at once, so their shaders can be compiled before they're needed. */
  setAllVisible(visible: boolean): void {
    for (const pool of this.projectiles.values()) for (const m of pool) m.visible = visible;
    for (const f of this.flashes) f.mesh.visible = visible;
    for (const d of this.decals) d.mesh.visible = visible;
  }

  update(frameSeconds: number): void {
    const { decal, flash } = this.look;
    for (const d of this.decals) {
      if (d.age >= d.life) continue;
      d.age += frameSeconds;
      if (d.age >= d.life) d.mesh.visible = false;
      else d.mesh.material.opacity = (d.mesh.material.userData.opacity as number) * Math.min(1, (d.life - d.age) / decal.fadeSeconds);
    }
    for (const f of this.flashes) {
      if (f.age >= f.life) {
        f.mesh.visible = false;
        continue;
      }
      f.age += frameSeconds;
      const k = Math.min(1, f.age / f.life);
      f.mesh.scale.setScalar(f.radius * (flash.start + (1 - flash.start) * k));
      f.mesh.material.opacity = flash.opacity * (1 - k);
    }
  }
}

function projectileGeometry(look: ProjectileLook): THREE.BufferGeometry {
  if (look.shape === 'orb') return new THREE.SphereGeometry(look.radius, 12, 8);
  return new THREE.CylinderGeometry(look.radius, look.radius, look.length, 6).rotateX(Math.PI / 2);
}

function hidden<T extends THREE.Object3D>(scene: THREE.Scene, object: T): T {
  object.visible = false;
  scene.add(object);
  return object;
}
