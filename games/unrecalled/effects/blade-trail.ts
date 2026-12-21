import * as THREE from 'three';
import type { ArmPoint } from './fist-glow';

/** At most this many of the blade's places at once, enough for its fade at a high frame rate. */
const SAMPLES = 32;

interface Sample {
  inner: THREE.Vector3;
  outer: THREE.Vector3;
  age: number;
}

/**
 * A ribbon of light swept by a blade: each frame it's left, the blade's place between `inner` and `outer` is kept, and
 * the ribbon joins them, newest to oldest, each fading out over `seconds` of age. One mesh, made up front, its
 * vertices rewritten in place each frame.
 */
export class BladeTrail {
  private readonly samples: Sample[] = Array.from({ length: SAMPLES }, () => ({
    inner: new THREE.Vector3(), outer: new THREE.Vector3(), age: Infinity,
  }));
  private newest = -1;
  private readonly positions = new Float32Array(SAMPLES * 2 * 3);
  private readonly colours = new Float32Array(SAMPLES * 2 * 3);
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly colour = new THREE.Color();

  constructor(world: { add(object: THREE.Object3D): void }, private readonly seconds: number) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colours, 3).setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let k = 0; k < SAMPLES - 1; k++) {
      const a = k * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    world.add(this.mesh);
  }

  /** Keeps the blade's place this frame, from `inner` to `outer`. */
  leave(inner: ArmPoint, outer: ArmPoint): void {
    this.newest = (this.newest + 1) % SAMPLES;
    const sample = this.samples[this.newest]!;
    sample.inner.set(inner.x, inner.h, inner.y);
    sample.outer.set(outer.x, outer.h, outer.y);
    sample.age = 0;
  }

  /** Ages the ribbon by a frame and draws it in `colour` at `brightness`, fading in from its inner edge to the blade's tip. */
  update(frameSeconds: number, colour: number, brightness: number): void {
    let drawn = 0;
    for (let k = 0; k < SAMPLES && this.newest >= 0; k++) {
      const sample = this.samples[(this.newest - k + SAMPLES) % SAMPLES]!;
      if (sample.age >= this.seconds) break;
      const fade = 1 - sample.age / this.seconds;
      const shade = this.colour.set(colour).multiplyScalar(brightness * fade * fade);
      this.write(drawn * 2, sample.inner, shade, 0);
      this.write(drawn * 2 + 1, sample.outer, shade, 1);
      drawn += 1;
    }
    for (const sample of this.samples) sample.age += frameSeconds;
    this.mesh.visible = drawn > 1;
    if (!this.mesh.visible) return;
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, (drawn - 1) * 6);
    geometry.attributes.position!.needsUpdate = true;
    geometry.attributes.color!.needsUpdate = true;
  }

  hide(): void {
    for (const sample of this.samples) sample.age = Infinity;
    this.mesh.visible = false;
  }

  private write(vertex: number, at: THREE.Vector3, shade: THREE.Color, share: number): void {
    const i = vertex * 3;
    this.positions[i] = at.x;
    this.positions[i + 1] = at.y;
    this.positions[i + 2] = at.z;
    this.colours[i] = shade.r * share;
    this.colours[i + 1] = shade.g * share;
    this.colours[i + 2] = shade.b * share;
  }
}
