import * as THREE from 'three';
import { GROUND_MARK_ORDER } from '../../../engine/render/effects';
import { NOISE_GLSL } from '../../../engine/render/shader-noise';

const POOL = 3;
/** The cracks lie this far above the ground, under the dust. */
const HEIGHT = 0.02;
/** The cracks glow hot in their colour as they open, cooling to dark over this share of their time. */
const COOLS_BY = 0.15;

interface Crack {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  age: number;
  life: number;
}

/**
 * The floor cracked where something heavy came down: dark cracks running out from a shattered middle, glowing hot as
 * they open and cooling at once, lying a while and fading away at the end. Each is one draw, from a pool made up front.
 */
export class GroundCracks {
  private readonly cracks: Crack[] = [];

  /** `world` is what they're drawn in, such as the game's renderer; at most `pool` lie at once. */
  constructor(world: { add(object: THREE.Object3D): void }, pool = POOL) {
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < pool; i++) {
      const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          opacity: { value: 0 },
          heat: { value: 0 },
          seed: { value: 0 },
          colour: { value: new THREE.Color() },
          glow: { value: new THREE.Color() },
        },
        transparent: true,
        depthWrite: false,
      }));
      mesh.renderOrder = GROUND_MARK_ORDER;
      mesh.visible = false;
      world.add(mesh);
      this.cracks.push({ mesh, age: 0, life: 0 });
    }
  }

  /**
   * Cracks at `x`, `y`, `size` tiles across, dark in `colour` and glowing `glow` as they open, lying for `seconds`, the
   * last third of them fading away.
   */
  show(x: number, y: number, size: number, colour: number, glow: number, seconds: number): void {
    const c = this.cracks.find((candidate) => candidate.age >= candidate.life)
      ?? this.cracks.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    c.age = 0;
    c.life = seconds;
    const { uniforms } = c.mesh.material;
    uniforms.colour!.value.set(colour);
    uniforms.glow!.value.set(glow);
    uniforms.seed!.value = Math.random() * 100;
    c.mesh.position.set(x, HEIGHT, y);
    c.mesh.scale.setScalar(size / 2);
    c.mesh.rotation.y = Math.random() * Math.PI * 2;
    c.mesh.visible = true;
    this.age(c, 0);
  }

  setAllVisible(visible: boolean): void {
    for (const c of this.cracks) c.mesh.visible = visible && c.age < c.life;
  }

  update(frameSeconds: number): void {
    for (const c of this.cracks) {
      if (c.age >= c.life) {
        c.mesh.visible = false;
        continue;
      }
      this.age(c, c.age + frameSeconds);
    }
  }

  private age(c: Crack, age: number): void {
    c.age = age;
    const k = Math.min(1, age / c.life);
    const { uniforms } = c.mesh.material;
    // Lying whole for most of their time, then fading out over the last third.
    uniforms.opacity!.value = Math.min(1, (1 - k) * 3);
    uniforms.heat!.value = Math.max(0, 1 - k / COOLS_BY);
  }
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform float opacity;
uniform float heat;
uniform float seed;
uniform vec3 colour;
uniform vec3 glow;
varying vec2 vUv;

${NOISE_GLSL}

const float PI = 3.14159265;
const float CRACKS = 9.0;

// How near p is to a crack running out from the middle: 1 on it, 0 away from it. Each of the cracks runs out at its own
// angle, wandering as it goes, to its own length, thinning towards its end. The angle is measured in cracks, from
// -CRACKS / 2 to CRACKS / 2, so the sectors either side of where it wraps are told apart by their index round the
// circle, and an offset across the wrap is measured the short way round, or the crack there would break off.
float radial(vec2 p) {
  float r = length(p);
  float a = atan(p.y, p.x) / (2.0 * PI) * CRACKS;
  float near = 0.0;
  for (int k = -1; k <= 1; k++) {
    float i = floor(a) + float(k);
    float id = mod(i, CRACKS);
    float angle = i + 0.5 + (hash(vec2(id, seed)) - 0.5) * 0.7 + (fbm(vec2(r * 5.0, id * 3.1 + seed)) - 0.5) * 0.9;
    float reach = 0.45 + 0.5 * hash(vec2(seed, id));
    float d = a - angle;
    d -= CRACKS * floor(d / CRACKS + 0.5);
    float off = abs(d) / CRACKS * 2.0 * PI * r;
    float width = mix(0.035, 0.004, r / reach);
    near = max(near, (1.0 - smoothstep(width * 0.5, width, off)) * step(r, reach));
  }
  return near;
}

// The middle shattered into pieces: near the edges of cells round it.
float shattered(vec2 p) {
  vec2 g = floor(p * 6.0);
  vec2 f = fract(p * 6.0);
  float first = 8.0;
  float second = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 cell = vec2(float(x), float(y));
      vec2 point = cell + vec2(hash(g + cell + seed), hash(g + cell + seed + 7.0)) - f;
      float d = dot(point, point);
      if (d < first) { second = first; first = d; }
      else if (d < second) second = d;
    }
  }
  float edge = sqrt(second) - sqrt(first);
  return (1.0 - smoothstep(0.03, 0.08, edge)) * (1.0 - smoothstep(0.18, 0.32, length(p)));
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float crack = max(radial(p), shattered(p));
  // A dark scorch under the middle, where it came down.
  float scorch = (1.0 - smoothstep(0.0, 0.35, r)) * 0.45;
  float a = max(crack, scorch) * opacity * (1.0 - smoothstep(0.92, 1.0, r));
  vec3 c = mix(colour, glow, heat * crack);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;
