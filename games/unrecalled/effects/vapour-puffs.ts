import * as THREE from 'three';

/** Puffs drifting at once; the oldest give way to new ones. */
const CAPACITY = 24;
/** A puff fades in over this share of its life, and grows to this many times the size it starts at. */
const FADE_IN = 0.15;
const GROWTH = 2.6;

interface Puff {
  x: number;
  y: number;
  h: number;
  size: number;
  rise: number;
  age: number;
  life: number;
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Puffs of vapour, such as steam venting off something hot: soft round clouds rising, swelling and thinning away,
 * always facing the camera. Every puff lives in one instanced mesh, made up front, so any number costs one draw.
 */
export class VapourPuffs {
  private readonly puffs: Puff[] = [];
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private busy = false;
  private readonly matrix = new THREE.Matrix4();
  private readonly shade = new THREE.Color();

  /** `world` is what they're drawn in, such as the game's renderer; `colour` and `opacity` how thick they start. */
  constructor(world: { add(object: THREE.Object3D): void }, colour: number, opacity: number) {
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { colour: { value: new THREE.Color(colour) }, opacity: { value: opacity } },
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < CAPACITY; i++) {
      this.puffs.push({ x: 0, y: 0, h: 0, size: 0, rise: 0, age: 0, life: 0 });
      this.mesh.setMatrixAt(i, HIDDEN);
      this.mesh.setColorAt(i, this.shade.setScalar(0));
    }
    this.mesh.visible = false;
    world.add(this.mesh);
  }

  /** A puff at `x`, `y`, `height` tiles up, `size` tiles across to start with, rising `rise` tiles a second for `seconds`. */
  puff(x: number, y: number, height: number, size: number, rise: number, seconds: number): void {
    const p = this.puffs[this.next]!;
    this.next = (this.next + 1) % CAPACITY;
    p.x = x;
    p.y = y;
    p.h = height;
    p.size = size;
    p.rise = rise;
    p.age = 0;
    p.life = seconds;
    this.busy = true;
    this.mesh.visible = true;
  }

  update(frameSeconds: number): void {
    if (!this.busy) return;
    let alive = false;
    for (let i = 0; i < CAPACITY; i++) {
      const p = this.puffs[i]!;
      if (p.age >= p.life) continue;
      p.age += frameSeconds;
      const t = p.age / p.life;
      if (t >= 1) {
        this.mesh.setMatrixAt(i, HIDDEN);
        this.mesh.setColorAt(i, this.shade.setScalar(0));
        continue;
      }
      alive = true;
      p.h += p.rise * frameSeconds;
      const size = p.size * (1 + (GROWTH - 1) * Math.sqrt(t));
      this.matrix.makeScale(size, size, size).setPosition(p.x, p.h, p.y);
      this.mesh.setMatrixAt(i, this.matrix);
      const thickness = t < FADE_IN ? t / FADE_IN : (1 - t) / (1 - FADE_IN);
      this.mesh.setColorAt(i, this.shade.setScalar(thickness));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.busy = alive;
    this.mesh.visible = alive;
  }

  /** Shows or hides every puff at once, so the shader compiles before play rather than the first time one vents. */
  setAllVisible(visible: boolean): void {
    this.mesh.visible = visible || this.busy;
  }
}

/** Each puff a quad facing the camera, as big as its instance's scale, its thickness carried in its instance colour. */
const VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vThickness;
void main() {
  vUv = uv;
  vThickness = instanceColor.r;
  vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  centre.xy += position.xy * length(instanceMatrix[0].xyz);
  gl_Position = projectionMatrix * centre;
}`;

/** Soft and round, thickest in the middle and thinning to nothing at its edge. */
const FRAGMENT = /* glsl */ `
uniform vec3 colour;
uniform float opacity;
varying vec2 vUv;
varying float vThickness;
void main() {
  float fromMiddle = length(vUv * 2.0 - 1.0);
  float cloud = 1.0 - smoothstep(0.15, 1.0, fromMiddle);
  gl_FragColor = vec4(colour, cloud * cloud * vThickness * opacity);
}`;
