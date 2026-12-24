import * as THREE from 'three';
import type { CrackLook } from './plating-wear';

/**
 * How a coat of armour looks over a lit material: a dark metal (`colour`, `metalness`, `roughness`) with a sheen at its
 * edges, where it turns from the eye (`rim`: `colour` at `strength`, narrower the higher its `power`), made of plates
 * `bands` to its height above `from` of it (a share of its height from its foot), with a seam down its middle, the
 * seams between them `width` across (a share of a plate's height) in `colour`; as it wears, cracks across it, the
 * game's own pattern of cells about `cellsAcross` to its height, only `share` of the edges between them ever cracking,
 * opening from the front at `origin` of its height outwards, as far as `reach` of its size by the time it breaks: dark
 * gaps in `colour` edged with the material beneath, lit from inside in `glow` at `glowStrength`; and chips flaking off
 * it, showing the material beneath.
 */
export interface ArmourCoatLook {
  colour: number;
  metalness: number;
  roughness: number;
  rim: { colour: number; strength: number; power: number };
  plates: { bands: number; from: number; width: number; colour: number };
  cracks: CrackLook & {
    cellsAcross: number; share: number; origin: number; reach: number; colour: number; glow: number; glowStrength: number;
  };
}

/** What a coat's shader reads: how far it's on (`armour`), its wear, where it sits and how it looks. */
export interface CoatUniforms {
  [name: string]: THREE.IUniform;
  coatArmour: THREE.IUniform<number>;
  coatWear: THREE.IUniform<number>;
  coatFlake: THREE.IUniform<number>;
  coatCrackWidth: THREE.IUniform<number>;
  coatGleam: THREE.IUniform<THREE.Color>;
  coatMetalness: THREE.IUniform<number>;
  coatRoughness: THREE.IUniform<number>;
  coatRim: THREE.IUniform<THREE.Color>;
}

/** The attribute holding where each point of a coated part lies as it rests, which the coat's seams and cracks follow. */
const COAT_AT = 'coatAt';

/**
 * The uniforms of a coat over parts whose resting points lie in `bounds`: its plates and cells sized to their height,
 * its cracks opening from the middle of their front, at `cracks.origin` of their height.
 */
export function coatUniforms(look: ArmourCoatLook, bounds: THREE.Box3): CoatUniforms {
  const size = bounds.getSize(new THREE.Vector3());
  const height = Math.max(size.y, 1e-6);
  const bandHeight = height / look.plates.bands;
  const { cracks } = look;
  return {
    coatArmour: { value: 0 },
    coatWear: { value: 0 },
    coatFlake: { value: 0 },
    coatCrackWidth: { value: cracks.width[0] },
    coatGleam: { value: new THREE.Color(0) },
    coatCellSize: { value: height / cracks.cellsAcross },
    coatBandHeight: { value: bandHeight },
    coatSeamWidth: { value: look.plates.width * bandHeight },
    coatSeamsFrom: { value: bounds.min.y + look.plates.from * height },
    coatMiddle: { value: new THREE.Vector3((bounds.min.x + bounds.max.x) / 2, (bounds.min.y + bounds.max.y) / 2, bounds.max.z) },
    coatCrackOrigin: { value: new THREE.Vector3((bounds.min.x + bounds.max.x) / 2, bounds.min.y + cracks.origin * height, bounds.max.z) },
    coatCrackShare: { value: cracks.share },
    coatCrackReach: { value: cracks.reach },
    coatReach: { value: Math.max(size.x, size.y, size.z) },
    coatColour: { value: new THREE.Color(look.colour) },
    coatMetalness: { value: look.metalness },
    coatRoughness: { value: look.roughness },
    coatRim: { value: new THREE.Color(look.rim.colour).multiplyScalar(look.rim.strength) },
    coatRimPower: { value: look.rim.power },
    coatSeamColour: { value: new THREE.Color(look.plates.colour) },
    coatCrackColour: { value: new THREE.Color(cracks.colour) },
    coatGlowColour: { value: new THREE.Color(cracks.glow).multiplyScalar(cracks.glowStrength) },
  };
}

/**
 * Lit materials wearing a coat, each drawing it over its own look by its uniforms, from the resting points of its
 * part (`setRestingPoints`). The engine's light map makes each lit material add its light once it's placed in the
 * world, replacing how the material was changed before, so `keep` puts the coat back on top of whatever else changes
 * it, and is called every frame before drawing; it costs a recompile only when something has changed it.
 */
export class CoatedMaterials {
  private readonly coated: { material: THREE.Material; uniforms: CoatUniforms; patched: THREE.Material['onBeforeCompile'] | null }[] = [];

  add(material: THREE.Material, uniforms: CoatUniforms): void {
    const entry = { material, uniforms, patched: null };
    this.coated.push(entry);
    material.addEventListener('dispose', () => {
      const at = this.coated.indexOf(entry);
      if (at >= 0) this.coated.splice(at, 1);
    });
  }

  keep(): void {
    for (const entry of this.coated) {
      const { material, uniforms } = entry;
      if (material.onBeforeCompile === entry.patched) continue;
      const before = material.onBeforeCompile;
      const beforeKey = material.customProgramCacheKey;
      entry.patched = (shader, renderer) => {
        before.call(material, shader, renderer);
        coat(shader, uniforms);
      };
      material.onBeforeCompile = entry.patched;
      const key = beforeKey.call(material);
      material.customProgramCacheKey = () => `${key}|armour-coat`;
      material.needsUpdate = true;
    }
  }
}

/**
 * Where each point of `mesh`'s shape lies as it rests, in threes, for a coat over it to follow: made by `points` the
 * first time and kept on its shape, which every copy of the model shares.
 */
export function setRestingPoints(mesh: THREE.Mesh, points: () => Float32Array): ArrayLike<number> {
  const had = mesh.geometry.getAttribute(COAT_AT);
  if (had) return had.array;
  const made = points();
  mesh.geometry.setAttribute(COAT_AT, new THREE.BufferAttribute(made, 3));
  return made;
}

/** Where each point of `mesh`, a part of `model`, lies as the model rests, with no bones bending it, in the model's own space. */
export function restingPoints(model: THREE.Object3D, mesh: THREE.Mesh): Float32Array {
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

function coat(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: CoatUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec3 ${COAT_AT};\nvarying vec3 vCoatAt;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCoatAt = ${COAT_AT};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${COAT_GLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec4 coatHere = coatMarks(vCoatAt);
      diffuseColor.rgb = mix(diffuseColor.rgb, coatColour, coatHere.x);
      diffuseColor.rgb = mix(diffuseColor.rgb, coatSeamColour, coatHere.w);
      diffuseColor.rgb = mix(diffuseColor.rgb, coatCrackColour, coatHere.y);`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, coatRoughness, coatHere.x);
      roughnessFactor = mix(roughnessFactor, 1.0, coatHere.y);`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = mix(metalnessFactor, coatMetalness, coatHere.x);
      metalnessFactor = mix(metalnessFactor, 0.0, coatHere.y);`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float coatEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), coatRimPower);
      totalEmissiveRadiance += coatGlowColour * coatHere.z + (coatGleam + coatRim * coatEdge) * max(0.0, coatHere.x - coatHere.y);`);
}

const COAT_GLSL = /* glsl */ `
varying vec3 vCoatAt;
uniform float coatArmour;
uniform float coatWear;
uniform float coatFlake;
uniform float coatCrackWidth;
uniform float coatCellSize;
uniform float coatBandHeight;
uniform float coatSeamWidth;
uniform float coatSeamsFrom;
uniform vec3 coatMiddle;
uniform vec3 coatCrackOrigin;
uniform float coatCrackShare;
uniform float coatCrackReach;
uniform float coatReach;
uniform vec3 coatColour;
uniform float coatMetalness;
uniform float coatRoughness;
uniform vec3 coatSeamColour;
uniform vec3 coatCrackColour;
uniform vec3 coatGlowColour;
uniform vec3 coatGleam;
uniform vec3 coatRim;
uniform float coatRimPower;

vec3 coatHash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}

float coatHash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

// How much of the coat covers a point (x), how dark a crack is there (y), how bright the glow in it is (z), and how
// much a seam between plates shows (w).
vec4 coatMarks(vec3 at) {
  if (coatArmour <= 0.0) return vec4(0.0);
  float share = coatArmour;
  float line = 0.0;
  float glow = 0.0;
  if (coatWear > 0.0) {
    vec3 p = at / coatCellSize;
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
          vec3 off = near + coatHash3(cell + near) - inCell;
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
    float edge = sqrt(second) - sqrt(nearest);
    if (coatHash(nearestCell + 17.0) < coatFlake) {
      // A chip flaked off: the material beneath shows, ringed by the coat's broken edge.
      share = 0.0;
      line = coatArmour * (1.0 - smoothstep(0.0, coatCrackWidth * 0.5, edge));
    } else {
      // Some edges between two cells crack, each once the coat has worn past its own share, those nearest where it's hit
      // first, spreading outwards from there as it wears.
      float spread = clamp(length(at - coatCrackOrigin) / coatReach, 0.0, 1.0);
      float opensAt = 0.02 + coatHash(nearestCell + secondCell) * 0.3 + spread / coatCrackReach;
      bool cracks = coatHash(nearestCell + secondCell + 5.3) < coatCrackShare;
      if (cracks && opensAt <= coatWear) {
        // A dark gap, its broken edges showing a thin line of the material beneath, a dim glow deep in it.
        line = share * (1.0 - smoothstep(coatCrackWidth * 0.5, coatCrackWidth * 0.7, edge));
        float lip = smoothstep(coatCrackWidth * 0.5, coatCrackWidth * 0.7, edge)
          * (1.0 - smoothstep(coatCrackWidth * 0.8, coatCrackWidth, edge));
        float core = 1.0 - smoothstep(0.0, coatCrackWidth * 0.3, edge);
        glow = share * core * (0.25 + 0.75 * coatWear);
        share *= 1.0 - lip;
      }
    }
  }
  float band = abs(fract((at.y - coatMiddle.y) / coatBandHeight + 0.5) - 0.5) * coatBandHeight;
  if (at.y < coatSeamsFrom) band = coatBandHeight;
  float seam = share * (1.0 - smoothstep(coatSeamWidth * 0.5, coatSeamWidth, min(band, abs(at.x - coatMiddle.x))));
  return vec4(share, line, glow, seam);
}
`;
