import * as THREE from 'three';
import { EnergyDomes } from './energy-domes';
import { GoalArrow } from './goal-arrow';
import { Lightning } from './lightning';
import type { EffectsLook } from './look';

/** Heights above the ground, in tiles. */
const PROJECTILE_HEIGHT = 0.52;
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

/** A circle on the ground, such as a warning of where something will land, this see-through (0 to 1). */
export interface GroundCircleView {
  x: number;
  y: number;
  radius: number;
  opacity: number;
}

export interface ItemView {
  kind: string;
  x: number;
  y: number;
  z: number;
}



interface Decal {
  mesh: THREE.Mesh<THREE.CircleGeometry, THREE.MeshLambertMaterial>;
  age: number;
  life: number;
}

interface Puff {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Marks on the ground fade over their last few seconds. */
const DECAL_FADE_SECONDS = 3;
const DECAL_POOL = 48;
/**
 * Marks and spills on the ground are drawn before every other see-through thing, so glows, beams and flying shots
 * above them always show over them.
 */
export const GROUND_MARK_ORDER = -1;
const PUFF_POOL = 32;

interface Flash {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  radius: number;
}

/**
 * Projectiles, circles on the ground and flashes, drawn from pools of meshes made up front, so nothing is created
 * during play.
 */
export class Effects {
  /** Each kind of projectile's pool, by the kind's name in the game's look. */
  private readonly projectiles = new Map<string, THREE.Mesh[]>();
  private readonly projectilesUsed = new Map<string, number>();
  private readonly circles: Array<THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>> = [];
  private readonly flashes: Flash[] = [];
  private readonly lightning: Lightning;
  private readonly domes: EnergyDomes;
  /** An arrow on the ground pointing the way somewhere, if the look has one. */
  readonly goalArrow: GoalArrow | null;
  private readonly items = new Map<string, THREE.Mesh[]>();
  private readonly itemsUsed = new Map<string, number>();
  private readonly decals: Decal[] = [];
  private readonly puffs: Puff[] = [];

  /** `lit` makes a material take the light falling on it, for the marks on the ground. */
  constructor(scene: THREE.Scene, colours: EffectsLook, cameraElevation: number, lit: (material: THREE.Material) => void) {
    const shapes = {
      orb: new THREE.SphereGeometry(0.15, 12, 8),
      bolt: new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6).rotateX(Math.PI / 2),
    };
    const projectileKinds = Object.entries(colours.projectiles).map(([kind, look]) => {
      const pool: THREE.Mesh[] = [];
      this.projectiles.set(kind, pool);
      return { pool, geometry: shapes[look.shape], material: new THREE.MeshBasicMaterial({ color: look.colour }) };
    });
    const circleGeometry = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    const flashGeometry = new THREE.SphereGeometry(1, 16, 10);
    const itemGeometry = new THREE.CylinderGeometry(0.12, 0.12, 0.06, 14);
    for (let i = 0; i < DECAL_POOL; i++) {
      const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
      lit(material);
      const mesh = hidden(scene, new THREE.Mesh(circleGeometry, material));
      mesh.renderOrder = GROUND_MARK_ORDER;
      this.decals.push({ mesh, age: 0, life: 0 });
    }
    const puffGeometry = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < PUFF_POOL; i++) {
      this.puffs.push({
        mesh: hidden(scene, new THREE.Mesh(puffGeometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))),
        age: 0, life: 0, vx: 0, vy: 0, vz: 0,
      });
    }
    for (const [kind, colour] of Object.entries(colours.items)) {
      const material = new THREE.MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.35 });
      const pool: THREE.Mesh[] = [];
      for (let i = 0; i < POOL_SIZE; i++) pool.push(hidden(scene, new THREE.Mesh(itemGeometry, material)));
      this.items.set(kind, pool);
    }
    this.lightning = new Lightning(scene);
    this.domes = new EnergyDomes(scene);
    this.goalArrow = colours.arrow === undefined ? null : new GoalArrow(scene, colours.arrow, cameraElevation);
    for (let i = 0; i < POOL_SIZE; i++) {
      for (const { pool, geometry, material } of projectileKinds) pool.push(hidden(scene, new THREE.Mesh(geometry, material)));
      this.circles.push(
        hidden(scene, new THREE.Mesh(circleGeometry, new THREE.MeshBasicMaterial({
          color: colours.groundCircle, transparent: true, depthWrite: false,
        }))),
      );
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
      mesh.position.set(p.prevX + (p.x - p.prevX) * alpha, PROJECTILE_HEIGHT, p.prevY + (p.y - p.prevY) * alpha);
      mesh.rotation.y = Math.atan2(p.vx, p.vy);
    }
    for (const [kind, pool] of this.projectiles) {
      for (let i = used.get(kind) ?? 0; i < POOL_SIZE; i++) pool[i]!.visible = false;
    }
  }

  /** Items lying on the ground, bobbing gently so they catch the eye. */
  showItems(items: readonly ItemView[], seconds: number): void {
    const used = this.itemsUsed;
    used.clear();
    for (const item of items) {
      const pool = this.items.get(item.kind);
      const n = used.get(item.kind) ?? 0;
      const mesh = pool?.[n];
      if (!mesh) continue;
      used.set(item.kind, n + 1);
      mesh.visible = true;
      const bob = item.z > 0 ? 0 : Math.sin(seconds * 3 + item.x * 7) * 0.03;
      mesh.position.set(item.x, 0.08 + item.z + bob, item.y);
      mesh.rotation.y = seconds * 1.5 + item.y;
    }
    for (const [kind, pool] of this.items) {
      for (let i = used.get(kind) ?? 0; i < POOL_SIZE; i++) pool[i]!.visible = false;
    }
  }

  showGroundCircles(circles: readonly GroundCircleView[]): void {
    for (let i = 0; i < POOL_SIZE; i++) {
      const circle = this.circles[i]!;
      const c = circles[i];
      circle.visible = Boolean(c);
      if (!c) continue;
      circle.position.set(c.x, 0.03, c.y);
      circle.scale.setScalar(c.radius);
      circle.material.opacity = c.opacity;
    }
  }

  /**
   * A lightning stroke from one point to another, `fromHeight` and `toHeight` tiles above the ground, crackling for
   * `seconds` after waiting `delay` seconds; `width` scales it, for thinner branches.
   */
  arc(
    fromX: number, fromY: number, fromHeight: number, toX: number, toY: number, toHeight: number,
    colour: number, seconds: number, delay = 0, width = 1,
  ): void {
    this.lightning.strike(fromX, fromY, fromHeight, toX, toY, toHeight, colour, seconds, delay, width);
  }

  flash(x: number, y: number, radius: number, colour: number, seconds: number): void {
    const f = this.flashes.find((candidate) => candidate.age >= candidate.life) ?? this.flashes[0]!;
    f.age = 0;
    f.life = seconds;
    f.radius = radius;
    f.mesh.material.color.set(colour);
    f.mesh.position.set(x, 0.4, y);
    f.mesh.visible = true;
  }

  /** A dome of energy `radius` tiles across, standing in glowing mist, for a burst of lightning. */
  dome(x: number, y: number, radius: number, colour: number, seconds: number): void {
    this.domes.show(x, y, 0.4, radius, colour, seconds);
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

  /** A puff of smoke rising from a point `height` tiles up, drifting with the given velocity in tiles a second. */
  smoke(x: number, y: number, height: number, vx: number, vy: number, vz: number, colour: number, seconds: number): void {
    const p = this.puffs.find((candidate) => candidate.age >= candidate.life) ?? this.puffs[0]!;
    p.age = 0;
    p.life = seconds;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.mesh.position.set(x, height, y);
    p.mesh.material.color.set(colour);
    p.mesh.visible = true;
  }

  /** Shows or hides every pooled mesh at once, so their shaders can be compiled before they're needed. */
  setAllVisible(visible: boolean): void {
    for (const list of [...this.projectiles.values(), this.circles]) for (const m of list) m.visible = visible;
    for (const f of this.flashes) f.mesh.visible = visible;
    this.domes.setAllVisible(visible);
    this.goalArrow?.setVisible(visible);
    for (const d of this.decals) d.mesh.visible = visible;
    for (const p of this.puffs) p.mesh.visible = visible;
    for (const pool of this.items.values()) for (const m of pool) m.visible = visible;
  }

  update(frameSeconds: number): void {
    this.lightning.update(frameSeconds);
    this.domes.update(frameSeconds);
    for (const d of this.decals) {
      if (d.age >= d.life) continue;
      d.age += frameSeconds;
      if (d.age >= d.life) d.mesh.visible = false;
      else d.mesh.material.opacity = (d.mesh.material.userData.opacity as number) * Math.min(1, (d.life - d.age) / DECAL_FADE_SECONDS);
    }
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
      p.mesh.scale.setScalar(0.12 + 0.3 * k);
      p.mesh.material.opacity = 0.35 * (1 - k);
    }
    for (const f of this.flashes) {
      if (f.age >= f.life) {
        f.mesh.visible = false;
        continue;
      }
      f.age += frameSeconds;
      const k = Math.min(1, f.age / f.life);
      f.mesh.scale.setScalar(f.radius * (0.4 + 0.6 * k));
      f.mesh.material.opacity = 0.6 * (1 - k);
    }
  }
}

function hidden<T extends THREE.Object3D>(scene: THREE.Scene, object: T): T {
  object.visible = false;
  scene.add(object);
  return object;
}
