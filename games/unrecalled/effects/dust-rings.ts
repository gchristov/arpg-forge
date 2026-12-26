import * as THREE from 'three';
import { NOISE_GLSL } from '../../../engine/render/shader-noise';

const POOL = 4;
/** The ring lies this far above the ground, over its marks. */
const HEIGHT = 0.04;
/** A ring starts at this share of its full size and spreads out fast, slowing as it goes. */
const START = 0.35;

interface Ring {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  age: number;
  life: number;
  size: number;
}

/**
 * Dust kicked up off the ground by something heavy: a low ring of billowing smoke spreading out from a point and
 * thinning away. Drawn from a pool made up front.
 */
export class DustRings {
  private readonly rings: Ring[] = [];

  /** `world` is what they're drawn in, such as the game's renderer; at most `pool` show at once. */
  constructor(world: { add(object: THREE.Object3D): void }, pool = POOL) {
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < pool; i++) {
      const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          spread: { value: 0 },
          thickness: { value: 0 },
          seed: { value: 0 },
          colour: { value: new THREE.Color() },
        },
        transparent: true,
        depthWrite: false,
      }));
      mesh.visible = false;
      world.add(mesh);
      this.rings.push({ mesh, age: 0, life: 0, size: 0 });
    }
  }

  /** A ring at `x`, `y` spreading to `size` tiles across over `seconds`, `thickness` 1 at its look's own. */
  show(x: number, y: number, size: number, thickness: number, colour: number, seconds: number): void {
    const r = this.rings.find((candidate) => candidate.age >= candidate.life)
      ?? this.rings.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    r.age = 0;
    r.life = seconds;
    r.size = size;
    const { uniforms } = r.mesh.material;
    uniforms.colour!.value.set(colour);
    uniforms.thickness!.value = thickness;
    uniforms.seed!.value = Math.random() * 100;
    r.mesh.position.set(x, HEIGHT, y);
    r.mesh.rotation.y = Math.random() * Math.PI * 2;
    r.mesh.visible = true;
  }

  setAllVisible(visible: boolean): void {
    for (const r of this.rings) r.mesh.visible = visible && r.age < r.life;
  }

  update(frameSeconds: number): void {
    for (const r of this.rings) {
      if (r.age >= r.life) {
        r.mesh.visible = false;
        continue;
      }
      r.age += frameSeconds;
      const k = Math.min(1, r.age / r.life);
      r.mesh.scale.setScalar((r.size / 2) * (START + (1 - START) * (1 - (1 - k) ** 3)));
      r.mesh.material.uniforms.spread!.value = k;
    }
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
uniform float spread;
uniform float thickness;
uniform float seed;
uniform vec3 colour;
varying vec2 vUv;

${NOISE_GLSL}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p);
  // Puffs of smoke in a band that thins out behind its leading edge as it spreads, so the middle clears.
  float puffs = fbm(p * 4.0 + vec2(seed, spread * 1.5)) * 0.65 + fbm(p * 9.0 - vec2(spread * 2.0, seed)) * 0.35;
  float edge = 0.78;
  float band = exp(-pow((d - edge) / (0.16 + 0.22 * spread), 2.0));
  float a = band * smoothstep(0.3, 0.75, puffs) * (1.0 - smoothstep(0.9, 1.0, d));
  // Thick at once, thinning away as it spreads.
  a *= thickness * (1.0 - spread) * (1.0 - spread) * 0.85;
  gl_FragColor = vec4(colour * (0.8 + 0.4 * puffs), clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;
