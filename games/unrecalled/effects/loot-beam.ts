import * as THREE from 'three';

/** Steps round the ring and the beam. */
const SEGMENTS = 32;
/** The ring is brightest at this share of its radius, fading to a faint glow inside it and to nothing at its edge. */
const RING_MIDDLE = 0.82;
const RING_INNER = 0.6;
/** Inside the ring the floor glows this faintly, so it reads as a pool of light rather than a hole. */
const RING_FILL = 0.18;

/**
 * How an item on the floor is marked, in tiles: a glowing `ring` round under it, and a soft beam of light `beam.radius`
 * either side of its middle rising `beam.height` from it, fading out as it rises, brightest down its middle.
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
 * A unit ring flat on the floor and a unit beam standing on it, each vertex carrying how bright it is (`shine`) and how
 * far across the beam it is (`across`, -1 to 1; 0 off the beam, for the ring), so the shader can size the two apart
 * and turn the beam to face the camera.
 */
function beamGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const shine: number[] = [];
  const across: number[] = [];
  const indices: number[] = [];
  const quads = (start: number, rows: number, row: number): void => {
    for (let r = 0; r < rows - 1; r++) {
      for (let k = 0; k < row - 1; k++) {
        const a = start + r * row + k;
        indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    }
  };
  const ringRadii = [0, RING_INNER, RING_MIDDLE, 1];
  const ringShines = [RING_FILL, RING_FILL, 0.85, 0];
  let start = 0;
  for (let r = 0; r < ringRadii.length; r++) {
    for (let k = 0; k <= SEGMENTS; k++) {
      const a = (k / SEGMENTS) * Math.PI * 2;
      positions.push(Math.cos(a) * ringRadii[r]!, 0, Math.sin(a) * ringRadii[r]!);
      shine.push(ringShines[r]!);
      across.push(0);
    }
  }
  quads(start, ringRadii.length, SEGMENTS + 1);
  start = positions.length / 3;
  // Faded in off the floor too, so the beam's foot doesn't draw a hard line across the ring.
  const heights = [0, 0.1, 0.25, 0.6, 1];
  const beamShines = [0, 1, 0.75, 0.3, 0];
  for (let r = 0; r < heights.length; r++) {
    for (const side of [-1, 0, 1]) {
      positions.push(0, heights[r]!, 0);
      shine.push(beamShines[r]!);
      across.push(side === 0 ? 1e-3 : side);
    }
  }
  quads(start, heights.length, 3);
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  made.setAttribute('shine', new THREE.Float32BufferAttribute(shine, 1));
  made.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  made.setIndex(indices);
  return made;
}

const VERTEX = /* glsl */ `
  uniform float ring;
  uniform vec2 beam;
  attribute float shine;
  attribute float across;
  varying float vShine;
  varying float vAcross;
  void main() {
    vec3 centre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 world;
    if (across == 0.0) {
      world = (modelMatrix * vec4(position * ring, 1.0)).xyz;
    } else {
      // The beam stands upright, turned round to face the camera, so it reads as a soft shaft of light from any side.
      vec3 toCamera = cameraPosition - centre;
      vec3 side = normalize(vec3(toCamera.z, 0.0, -toCamera.x));
      world = centre + side * across * beam.x + vec3(0.0, position.y * beam.y, 0.0);
    }
    vShine = shine;
    vAcross = across;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 colour;
  varying float vShine;
  varying float vAcross;
  void main() {
    float middle = 1.0 - abs(vAcross);
    gl_FragColor = vec4(colour * vShine * middle * middle, 1.0);
  }
`;
