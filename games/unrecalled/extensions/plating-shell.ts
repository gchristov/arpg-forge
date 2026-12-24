import * as THREE from 'three';
import { addTwin, partsIn } from './part-twins';

/**
 * How U-7's plating looks on it, a thin shell of dark plated metal over its glass chest, from the copy of the chest the
 * model build raises off it (`raisedCopy`, in the model's `material`), shown only while plating is worn:
 *
 * - `colour`, `metalness` and `roughness`: the plated metal.
 * - `plates`: it's made of `bands` plates from top to bottom, either side of a seam down the middle, the seams between
 *   them `width` across (a share of a plate's height) in `colour`.
 * - `cracks`: a network of cracks across it, the game's own pattern of cells about `cellsAcross` to the shell's
 *   height, opening from its front as the plating wears, each `width` across (a share of a cell, from a first hit to
 *   all but broken), in `colour`, lit from inside by U-7's core in `glow` at `glowStrength`. Past `flakeFrom` worn,
 *   cells flake off, up to `flakeShare` of them by the time it breaks, leaving dark holes onto the glow.
 * - `gleam`: as it goes on or is made whole, it gleams in `colour` at `strength` for a moment, fading over `seconds`.
 */
export interface PlatingShellLook {
  material: string;
  colour: number;
  metalness: number;
  roughness: number;
  plates: { bands: number; width: number; colour: number };
  cracks: {
    cellsAcross: number;
    width: [number, number];
    colour: number;
    glow: number;
    glowStrength: number;
    flakeFrom: number;
    flakeShare: number;
  };
  gleam: { colour: number; strength: number; seconds: number };
}

/** What the shader drawing a shell's seams and cracks reads. */
interface MarkUniforms {
  [name: string]: THREE.IUniform;
  wear: THREE.IUniform<number>;
  flake: THREE.IUniform<number>;
  crackWidth: THREE.IUniform<number>;
  cellSize: THREE.IUniform<number>;
  bandHeight: THREE.IUniform<number>;
  seamWidth: THREE.IUniform<number>;
  middle: THREE.IUniform<THREE.Vector3>;
  reach: THREE.IUniform<number>;
  seamColour: THREE.IUniform<THREE.Color>;
  crackColour: THREE.IUniform<THREE.Color>;
  glowColour: THREE.IUniform<THREE.Color>;
}

/** The attribute holding where each point of a shell lies on it as it rests, which its seams and cracks follow. */
const RESTING = 'shellAt';

/**
 * U-7's plating, built into its body: `dress` turns the raised copy of its chest into the shell and lays its seams and
 * cracks over it, and `draw` each frame shows it while plating is worn, cracked by how much of it is `left` (1 whole,
 * towards 0 broken), gleaming as it goes on or is made whole (`gleam`).
 */
export function platingShell(look: PlatingShellLook) {
  const shells: { mesh: THREE.Mesh; marks: THREE.Mesh; metal: THREE.MeshStandardMaterial; uniforms: MarkUniforms }[] = [];
  let gleaming = 0;

  const dress = (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
    for (const mesh of partsIn(model, look.material)) {
      const metal = new THREE.MeshStandardMaterial({
        name: look.material, color: look.colour, metalness: look.metalness, roughness: look.roughness,
        emissive: look.gleam.colour, emissiveIntensity: 0,
      });
      keep(metal);
      // It marks where it's drawn as the part did, so the outline drawn of U-7 behind walls doesn't show through it.
      const was = mesh.material as THREE.Material;
      metal.stencilWrite = was.stencilWrite;
      metal.stencilRef = was.stencilRef;
      metal.stencilFunc = was.stencilFunc;
      metal.stencilZPass = was.stencilZPass;
      mesh.material = metal;
      mesh.visible = false;
      if (!mesh.geometry.getAttribute(RESTING)) mesh.geometry.setAttribute(RESTING, new THREE.BufferAttribute(restingPoints(model, mesh), 3));
      const uniforms = markUniforms(mesh.geometry.getAttribute(RESTING) as THREE.BufferAttribute, look);
      const markings = marksMaterial(uniforms);
      keep(markings);
      const marks = addTwin(mesh, markings);
      marks.visible = false;
      const shell = { mesh, marks, metal, uniforms };
      shells.push(shell);
      metal.addEventListener('dispose', () => {
        const at = shells.indexOf(shell);
        if (at >= 0) shells.splice(at, 1);
      });
    }
  };

  const gleam = (): void => {
    gleaming = 1;
  };

  const draw = (worn: boolean, left: number, frameSeconds: number): void => {
    gleaming = Math.max(0, gleaming - frameSeconds / look.gleam.seconds);
    const { cracks } = look;
    const wear = worn ? 1 - THREE.MathUtils.clamp(left, 0, 1) : 0;
    const flake = Math.max(0, (wear - cracks.flakeFrom) / (1 - cracks.flakeFrom)) * cracks.flakeShare;
    for (const shell of shells) {
      shell.mesh.visible = worn;
      shell.marks.visible = worn;
      shell.uniforms.wear.value = wear;
      shell.uniforms.flake.value = flake;
      shell.uniforms.crackWidth.value = THREE.MathUtils.lerp(cracks.width[0], cracks.width[1], wear);
      shell.metal.emissiveIntensity = gleaming * look.gleam.strength;
    }
  };

  /** Shows every shell and its marks, or hides them, so their shaders compile with a level's; the next `draw` puts them right. */
  const setAllVisible = (visible: boolean): void => {
    for (const shell of shells) {
      shell.mesh.visible = visible;
      shell.marks.visible = visible;
    }
  };

  return { dress, draw, gleam, setAllVisible };
}

function markUniforms(resting: THREE.BufferAttribute, look: PlatingShellLook): MarkUniforms {
  const box = new THREE.Box3().setFromBufferAttribute(resting);
  const size = box.getSize(new THREE.Vector3());
  const height = Math.max(size.y, 1e-6);
  const bandHeight = height / look.plates.bands;
  return {
    wear: { value: 0 },
    flake: { value: 0 },
    crackWidth: { value: look.cracks.width[0] },
    cellSize: { value: height / look.cracks.cellsAcross },
    bandHeight: { value: bandHeight },
    seamWidth: { value: look.plates.width * bandHeight },
    // The middle of the chest's front, as the model faces, where the seam runs down and the cracks open from.
    middle: { value: new THREE.Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z) },
    reach: { value: Math.max(size.x, size.y, size.z) },
    seamColour: { value: new THREE.Color(look.plates.colour) },
    crackColour: { value: new THREE.Color(look.cracks.colour) },
    glowColour: { value: new THREE.Color(look.cracks.glow).multiplyScalar(look.cracks.glowStrength) },
  };
}

/**
 * The seams and cracks drawn over the shell, sharing its shape and skeleton, fixed to the shell as it rests so they stay
 * put as it moves: thin seams between its plates, and, as it wears, dark cracks along the edges between cells, glowing
 * from inside, and whole cells flaked off. Everything else is left undrawn, so the shell shows through.
 */
function marksMaterial(uniforms: MarkUniforms): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, toneMapped: false,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 ${RESTING};\nvarying vec3 vShellAt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvShellAt = ${RESTING};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MARKS_GLSL}`)
      .replace('#include <opaque_fragment>', 'gl_FragColor = marksAt(vShellAt);');
  };
  material.customProgramCacheKey = () => 'plating-marks';
  return material;
}

const MARKS_GLSL = /* glsl */ `
varying vec3 vShellAt;
uniform float wear;
uniform float flake;
uniform float crackWidth;
uniform float cellSize;
uniform float bandHeight;
uniform float seamWidth;
uniform vec3 middle;
uniform float reach;
uniform vec3 seamColour;
uniform vec3 crackColour;
uniform vec3 glowColour;

vec3 shellHash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}

float shellHash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

vec4 crackAt(vec3 at) {
  vec3 p = at / cellSize;
  vec3 cell = floor(p);
  vec3 inCell = p - cell;
  float nearest = 8.0;
  float second = 8.0;
  vec3 nearestCell = cell;
  vec3 secondCell = cell;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      for (int z = -1; z <= 1; z++) {
        vec3 near = vec3(float(x), float(y), float(z));
        vec3 off = near + shellHash3(cell + near) - inCell;
        float d = dot(off, off);
        if (d < nearest) {
          second = nearest;
          secondCell = nearestCell;
          nearest = d;
          nearestCell = cell + near;
        } else if (d < second) {
          second = d;
          secondCell = cell + near;
        }
      }
    }
  }
  if (shellHash(nearestCell + 17.0) < flake) return vec4(mix(crackColour, glowColour, min(0.15, 0.03 + 0.1 * sqrt(nearest))), 1.0);
  float edge = sqrt(second) - sqrt(nearest);
  // Each edge between two cells cracks once the plating has worn past its own share, nearer the front first.
  float spread = clamp(length(at - middle) / reach, 0.0, 1.0);
  float opensAt = 0.02 + shellHash(nearestCell + secondCell) * 0.6 + spread * 0.5;
  if (opensAt > wear * 1.2) return vec4(0.0);
  float line = 1.0 - smoothstep(crackWidth * 0.5, crackWidth, edge);
  float core = 1.0 - smoothstep(0.0, crackWidth * 0.3, edge);
  return vec4(mix(crackColour, glowColour, core * (0.25 + 0.5 * wear)), line);
}

vec4 marksAt(vec3 at) {
  vec4 crack = wear > 0.0 ? crackAt(at) : vec4(0.0);
  float band = abs(fract((at.y - middle.y) / bandHeight + 0.5) - 0.5) * bandHeight;
  float seam = 1.0 - smoothstep(seamWidth * 0.5, seamWidth, min(band, abs(at.x - middle.x)));
  float shown = max(crack.a, seam * 0.85);
  if (shown <= 0.0) discard;
  vec3 colour = crack.a > 0.0 ? crack.rgb : seamColour;
  return vec4(colour, shown);
}
`;

/** Where each point of `mesh`, a part of `model`, lies as the model rests, with no bones bending it, in the model's own space. */
function restingPoints(model: THREE.Object3D, mesh: THREE.Mesh): Float32Array {
  model.updateMatrixWorld(true);
  const from = mesh.geometry.getAttribute('position');
  const points = new Float32Array(from.count * 3);
  const point = new THREE.Vector3();
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(mesh.matrixWorld);
  for (let v = 0; v < from.count; v++) {
    point.fromBufferAttribute(from, v);
    if (mesh instanceof THREE.SkinnedMesh) mesh.applyBoneTransform(v, point);
    point.applyMatrix4(toModel).toArray(points, v * 3);
  }
  return points;
}

/**
 * The shell as it rests on the model, centred on its middle: for drawing a piece of it on its own, such as lying on
 * the floor. Null if the model has no part in `material`.
 */
export function restingShell(model: THREE.Object3D, material: string): THREE.BufferGeometry | null {
  const [mesh] = partsIn(model, material);
  if (!mesh) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(restingPoints(model, mesh), 3));
  if (mesh.geometry.index) geometry.setIndex(mesh.geometry.index.clone());
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.translate(...geometry.boundingBox!.getCenter(new THREE.Vector3()).negate().toArray());
  return geometry;
}
