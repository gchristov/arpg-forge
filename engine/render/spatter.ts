import * as THREE from 'three';
import { GROUND_MARK_ORDER } from './effects';
import type { Range, SpatterLook } from './look';

/** Droplets and splats in flight or on the ground at once; the oldest give way to new ones. */
const DROPLETS = 96;
const SPLATS = 192;
/** Splats lie just above the ground and its marks, so they show over them. */
const SPLAT_HEIGHT = 0.015;
const UP = new THREE.Vector3(0, 1, 0);

interface Droplet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  colour: THREE.Color;
  flying: boolean;
}

interface Splat {
  x: number;
  y: number;
  size: number;
  /** Smeared this many times longer along the way the droplet was flying, which `facing` turns it to. */
  stretch: number;
  facing: THREE.Quaternion;
  colour: THREE.Color;
  age: number;
  lying: boolean;
}

/**
 * Liquid thrown off an actor, such as one being cut into: droplets fly out, fall and splat where they land,
 * and the splats lie a while before drying away. Drawn as two instanced meshes, so a whole spill costs two draw calls,
 * and made up front, so nothing is allocated while it plays.
 */
export class Spatter {
  private readonly droplets: Droplet[] = [];
  private readonly splats: Splat[] = [];
  private readonly dropletMesh: THREE.InstancedMesh;
  private readonly splatMesh: THREE.InstancedMesh;
  private nextDroplet = 0;
  private nextSplat = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly still = new THREE.Quaternion();
  private readonly yaw = new THREE.Quaternion();
  /** Stands in for a droplet when a puddle's blobs are laid down, giving each its colour and the way it's smeared. */
  private readonly flat: Droplet = { x: 0, y: 0, z: 0, vx: 1, vy: 0, vz: 0, size: 0, colour: new THREE.Color(), flying: false };

  /** `lit` makes a material take the light falling on it, so a spill under a light shows lit. */
  constructor(scene: THREE.Scene, private readonly look: SpatterLook, lit: (material: THREE.Material) => void) {
    this.dropletMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), DROPLETS);
    this.splatMesh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 10),
      new THREE.MeshPhysicalMaterial({ transparent: true, opacity: look.splat.opacity, depthWrite: false, roughness: 1, reflectivity: 0.5 }),
      SPLATS,
    );
    lit(this.splatMesh.material as THREE.Material);
    this.splatMesh.renderOrder = GROUND_MARK_ORDER;
    for (const mesh of [this.dropletMesh, this.splatMesh]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
      scene.add(mesh);
    }
    for (let i = 0; i < DROPLETS; i++) this.droplets.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, colour: new THREE.Color(), flying: false });
    for (let i = 0; i < SPLATS; i++) {
      this.splats.push({ x: 0, y: 0, size: 0, stretch: 1, facing: new THREE.Quaternion(), colour: new THREE.Color(), age: 0, lying: false });
    }
  }

  /**
   * How glossy splats are: their `roughness` and `reflectivity` (0 to 1) as a physical material's, so a spill can
   * shine with the room and the lights over it as a wet floor does. Matt until set.
   */
  shine(roughness: number, reflectivity: number): void {
    const material = this.splatMesh.material as THREE.MeshPhysicalMaterial;
    material.roughness = roughness;
    material.reflectivity = reflectivity;
  }

  /**
   * Throws `count` droplets of `colour` from `x`, `y`, `height` tiles up, mostly towards `dirX`, `dirY` along the
   * ground (a unit vector), spread wider by `spread`.
   */
  spray(x: number, y: number, height: number, dirX: number, dirY: number, colour: number, count: number, spread: number): void {
    const { droplet, fat } = this.look;
    for (let k = 0; k < count; k++) {
      const d = this.droplets[this.nextDroplet]!;
      this.nextDroplet = (this.nextDroplet + 1) % DROPLETS;
      const kind = Math.random() < fat.share ? fat : droplet;
      const speed = between(kind.speed);
      const sideways = (Math.random() * 2 - 1) * spread;
      d.x = x;
      d.y = y;
      d.z = height;
      d.vx = (dirX - dirY * sideways) * speed;
      d.vy = (dirY + dirX * sideways) * speed;
      d.vz = between(droplet.rise);
      d.size = between(kind.size);
      d.colour.set(colour);
      d.flying = true;
    }
  }

  /** Leaves an uneven puddle of `colour` about `radius` tiles across, as of liquid leaked from something broken. */
  puddle(x: number, y: number, radius: number, colour: number): void {
    const { puddle } = this.look;
    this.flat.colour.set(colour);
    const blobs = wholeBetween(puddle.blobs);
    for (let k = 0; k < blobs; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * puddle.spread;
      this.flat.vx = Math.cos(a);
      this.flat.vy = Math.sin(a);
      this.splat(this.flat, x + Math.cos(a) * r, y + Math.sin(a) * r, radius * between(puddle.size), between(puddle.stretch));
    }
  }

  update(frameSeconds: number): void {
    const { gravity, splat } = this.look;
    let flying = 0;
    for (const d of this.droplets) {
      if (!d.flying) continue;
      d.vz -= gravity * frameSeconds;
      d.x += d.vx * frameSeconds;
      d.y += d.vy * frameSeconds;
      d.z += d.vz * frameSeconds;
      if (d.z <= 0) {
        d.flying = false;
        this.land(d);
        continue;
      }
      this.matrix.compose(this.position.set(d.x, d.z, d.y), this.still, this.scale.setScalar(d.size));
      this.dropletMesh.setMatrixAt(flying, this.matrix);
      this.dropletMesh.setColorAt(flying, d.colour);
      flying++;
    }
    this.dropletMesh.count = flying;
    this.dropletMesh.instanceMatrix.needsUpdate = true;
    this.dropletMesh.instanceColor!.needsUpdate = true;

    let lying = 0;
    for (const s of this.splats) {
      if (!s.lying) continue;
      s.age += frameSeconds;
      const drying = s.age - splat.spreadSeconds - splat.lieSeconds;
      if (drying >= splat.drySeconds) {
        s.lying = false;
        continue;
      }
      const grown = Math.min(1, s.age / splat.spreadSeconds) * (drying > 0 ? 1 - drying / splat.drySeconds : 1);
      const size = s.size * grown;
      this.matrix.compose(this.position.set(s.x, SPLAT_HEIGHT, s.y), s.facing, this.scale.set(size * s.stretch, size, 1));
      this.splatMesh.setMatrixAt(lying, this.matrix);
      this.splatMesh.setColorAt(lying, s.colour);
      lying++;
    }
    this.splatMesh.count = lying;
    this.splatMesh.instanceMatrix.needsUpdate = true;
    this.splatMesh.instanceColor!.needsUpdate = true;
  }

  /** Where liquid can land, by tile; droplets that come down anywhere else, such as on a wall, are lost. */
  private landsOn: (tx: number, ty: number) => boolean = () => true;

  /** Clears every droplet and splat, for moving to another level whose ground `landsOn` says where liquid can lie. */
  clear(landsOn: (tx: number, ty: number) => boolean = () => true): void {
    this.landsOn = landsOn;
    for (const d of this.droplets) d.flying = false;
    for (const s of this.splats) s.lying = false;
    this.dropletMesh.count = 0;
    this.splatMesh.count = 0;
  }

  /** Shows one of each, so their shaders compile before play rather than mid-fight; then hides them again. */
  setAllVisible(visible: boolean): void {
    this.dropletMesh.count = visible ? 1 : 0;
    this.splatMesh.count = visible ? 1 : 0;
  }

  /** A droplet splats where it lands, and a fast one scatters a few tiny drops on ahead of it. */
  private land(d: Droplet): void {
    const { splat, splash } = this.look;
    const speed = Math.hypot(d.vx, d.vy);
    this.splat(d, d.x, d.y, d.size * between(splat.size), 1 + Math.min(splat.smear.most, speed * between(splat.smear.perSpeed)));
    const satellites = speed > splash.speed ? wholeBetween(splash.count) : 0;
    for (let k = 0; k < satellites; k++) {
      const ahead = between(splash.ahead);
      const aside = (Math.random() * 2 - 1) * splash.aside;
      const x = d.x + (d.vx * ahead - d.vy * aside) / speed;
      const y = d.y + (d.vy * ahead + d.vx * aside) / speed;
      this.splat(d, x, y, d.size * between(splash.size), between(splash.stretch));
    }
  }

  private splat(d: Droplet, x: number, y: number, size: number, stretch: number): void {
    if (!this.landsOn(Math.floor(x), Math.floor(y))) return;
    const s = this.splats[this.nextSplat]!;
    this.nextSplat = (this.nextSplat + 1) % SPLATS;
    s.x = x;
    s.y = y;
    s.size = size;
    s.stretch = stretch;
    this.yaw.setFromAxisAngle(UP, Math.atan2(-d.vy, d.vx));
    s.facing.multiplyQuaternions(this.yaw, this.turn);
    s.colour.copy(d.colour);
    s.age = 0;
    s.lying = true;
  }
}

const between = ([low, high]: Range): number => low + Math.random() * (high - low);

/** A whole number from `low` to `high`, both included. */
const wholeBetween = ([low, high]: Range): number => low + Math.floor(Math.random() * (high - low + 1));
