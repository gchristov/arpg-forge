import * as THREE from 'three';

/** Steps round the ring and the beam. */
const SEGMENTS = 32;
/** The ring is brightest at this share of its radius, fading to nothing inside it and at its edge. */
const RING_MIDDLE = 0.82;
const RING_INNER = 0.6;

/**
 * How an item on the floor is marked, in tiles: a glowing `ring` round under it, and a soft beam of light `beam.radius`
 * round rising `beam.height` from it, fading out as it rises, brightest down its middle.
 */
export interface LootBeamShape {
  ring: number;
  beam: { radius: number; height: number };
}

let geometry: THREE.BufferGeometry | null = null;

/**
 * A ring of light on the floor and a soft beam rising from it, in one mesh, adding its light to what's behind it and
 * left out of tone mapping, so a thing lying there reads as an item to pick up. Made once and moved each frame.
 */
export class LootBeam {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(world: { add(object: THREE.Object3D): void }) {
    geometry ??= beamGeometry();
    const material = new THREE.ShaderMaterial({
      uniforms: { colour: { value: new THREE.Color() }, ring: { value: 1 }, beam: { value: new THREE.Vector2(1, 1) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    world.add(this.mesh);
  }

  /** Shows it at `x`, `y`, shaped as `shape`, in `colour` at `brightness`. */
  show(x: number, y: number, shape: LootBeamShape, colour: number, brightness: number): void {
    if (brightness <= 0) return this.setVisible(false);
    const { mesh } = this;
    const { uniforms } = mesh.material;
    mesh.position.set(x, 0.015, y);
    (uniforms.colour!.value as THREE.Color).set(colour).multiplyScalar(brightness);
    uniforms.ring!.value = shape.ring;
    (uniforms.beam!.value as THREE.Vector2).set(shape.beam.radius, shape.beam.height);
    mesh.visible = true;
  }

  /** Hides it, or shows it as it was last shown, such as to compile its shader before it's needed. */
  setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }
}

/**
 * A unit ring flat on the floor and a unit open cylinder standing on it, each vertex carrying how bright it is
 * (`shine`) and which of the two it belongs to (`isBeam`), so the shader can size them apart.
 */
function beamGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const shine: number[] = [];
  const isBeam: number[] = [];
  const indices: number[] = [];
  const band = (radii: readonly number[], shines: readonly number[], heights: readonly number[], beam: number): void => {
    const start = positions.length / 3;
    for (let r = 0; r < radii.length; r++) {
      for (let k = 0; k <= SEGMENTS; k++) {
        const a = (k / SEGMENTS) * Math.PI * 2;
        positions.push(Math.cos(a) * radii[r]!, heights[r]!, Math.sin(a) * radii[r]!);
        shine.push(shines[r]!);
        isBeam.push(beam);
      }
    }
    const row = SEGMENTS + 1;
    for (let r = 0; r < radii.length - 1; r++) {
      for (let k = 0; k < SEGMENTS; k++) {
        const a = start + r * row + k;
        indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    }
  };
  band([RING_INNER, RING_MIDDLE, 1], [0, 0.85, 0], [0, 0, 0], 0);
  band([1, 1, 1, 1], [1, 0.75, 0.3, 0], [0, 0.2, 0.55, 1], 1);
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  made.setAttribute('shine', new THREE.Float32BufferAttribute(shine, 1));
  made.setAttribute('isBeam', new THREE.Float32BufferAttribute(isBeam, 1));
  made.setIndex(indices);
  return made;
}

const VERTEX = /* glsl */ `
  uniform float ring;
  uniform vec2 beam;
  attribute float shine;
  attribute float isBeam;
  varying float vShine;
  varying float vEdge;
  void main() {
    vec3 p = isBeam > 0.5 ? vec3(position.x * beam.x, position.y * beam.y, position.z * beam.x) : position * ring;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vec3 toCamera = normalize(cameraPosition - world.xyz);
    // The beam is brightest down its middle as seen, where it's looked at face on, fading towards its sides.
    vec3 outward = normalize(vec3(position.x, 0.0, position.z));
    vEdge = isBeam > 0.5 ? pow(abs(dot(outward, normalize(vec3(toCamera.x, 0.0, toCamera.z)))), 2.0) : 1.0;
    vShine = shine;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 colour;
  varying float vShine;
  varying float vEdge;
  void main() {
    gl_FragColor = vec4(colour * vShine * vEdge, 1.0);
  }
`;
