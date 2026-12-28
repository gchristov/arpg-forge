import * as THREE from 'three';
import { addTwin, partsIn } from './part-twins';

/**
 * Drawn after see-through parts such as glass, which are drawn in the usual order, 0, so a glow added on top of them
 * isn't dimmed by the glass over it.
 */
export const AFTER_GLASS = 1;
const HALO_SIZE = 64;
/** How long the glow takes to go out when its wearer dies, or to come back when they get up, in seconds. */
export const FADE_SECONDS = 0.8;

/**
 * How bright, from 0 (out) to 1, a glow is `seconds` after it was at `level`, fading towards out while its wearer is
 * `dead` and back to full while they're alive.
 */
export function glowAfter(level: number, dead: boolean, seconds: number): number {
  const step = seconds / FADE_SECONDS;
  return dead ? Math.max(0, level - step) : Math.min(1, level + step);
}

/** A soft round spot of light, brightest in the middle and fading to nothing at its edge. */
function haloMap(): THREE.DataTexture {
  const data = new Uint8Array(HALO_SIZE * HALO_SIZE * 4);
  for (let y = 0; y < HALO_SIZE; y++) {
    for (let x = 0; x < HALO_SIZE; x++) {
      const out = Math.hypot((x + 0.5) / HALO_SIZE * 2 - 1, (y + 0.5) / HALO_SIZE * 2 - 1);
      const light = Math.max(0, 1 - out) ** 2.2;
      data.set([255, 255, 255, light * 255], (y * HALO_SIZE + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, HALO_SIZE, HALO_SIZE);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

let halo: THREE.DataTexture | null = null;

/**
 * Makes the parts of a model in the named `materials` glow through whatever see-through part covers them: a twin of
 * each adds `colour` at `strength` over everything drawn before it, after the glass, though still hidden by anything
 * solid in front. Round the part in `spill.material`, a soft halo `spill.size` across, always facing the camera, adds
 * the light spilling out round it at `spill.strength`.
 *
 * The parts in the named `lit` materials glow by their own light, painted on by the model build, and fade with the rest.
 * Each of `halos` adds a soft halo `size` across at `strength` round each side's part of `material` carried by `bone`,
 * one on the left and one on the right, such as round a pair of eyes.
 *
 * `dress` adds the glow to a model; `draw` each frame fades every glow it added out while the one wearing it is dead,
 * and back in when they get up, and says how bright it is now, from 0 to 1, for the light they carry to follow; `tint`
 * changes the colour every glow it added shows, its own-lit parts' too, in place of `colour`, keeping their strengths.
 */
export function coreGlow({ materials, colour, strength, spill, lit: selfLit = [], halos = [] }: {
  materials: string[];
  colour: number;
  strength: number;
  spill?: { material: string; size: number; strength: number };
  lit?: string[];
  halos?: { material: string; bone: string; size: number; strength: number }[];
}) {
  /** Each glow added, and how strong its colour is at full brightness, until the figure wearing it is gone and it's disposed. */
  const glows = new Map<THREE.MeshBasicMaterial | THREE.SpriteMaterial, number>();
  /** Each part glowing by its own light, and how strongly it glows at full brightness. */
  const ownGlows = new Map<THREE.MeshStandardMaterial, number>();
  const shade = new THREE.Color(colour);
  let shown = colour;
  let lit = 1;
  const show = (): void => {
    for (const [material, full] of glows) material.color.copy(shade).multiplyScalar(full * lit);
    for (const [material, full] of ownGlows) material.emissiveIntensity = full * lit;
  };
  const glowing = <M extends THREE.MeshBasicMaterial | THREE.SpriteMaterial>(material: M, full: number): M => {
    glows.set(material, full);
    material.addEventListener('dispose', () => glows.delete(material));
    material.color.copy(shade).multiplyScalar(full * lit);
    return material;
  };
  const draw = (dead: boolean, frameSeconds: number): number => {
    const level = glowAfter(lit, dead, frameSeconds);
    if (level === lit) return lit;
    lit = level;
    show();
    return lit;
  };
  const tint = (next: number): void => {
    if (next === shown) return;
    shown = next;
    shade.setHex(next);
    for (const material of ownGlows.keys()) material.emissive.copy(shade);
    show();
  };
  const dressSelfLit = (model: THREE.Object3D): void => {
    for (const mesh of selfLit.flatMap((name) => partsIn(model, name))) {
      mesh.castShadow = false;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (ownGlows.has(material)) continue;
      ownGlows.set(material, material.emissiveIntensity);
      material.addEventListener('dispose', () => ownGlows.delete(material));
      material.emissiveIntensity *= lit;
      if (shown !== colour) material.emissive.copy(shade);
    }
  };
  const dress = (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
    dressSelfLit(model);
    dressHalos(model, keep);
    const meshes = materials.flatMap((name) => partsIn(model, name));
    if (meshes.length === 0) return;
    const glow = glowing(new THREE.MeshBasicMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }), strength);
    keep(glow);
    for (const mesh of meshes) {
      const twin = addTwin(mesh, glow);
      twin.castShadow = false;
      twin.renderOrder = AFTER_GLASS;
    }
    if (!spill) return;
    halo ??= haloMap();
    const light = glowing(new THREE.SpriteMaterial({
      map: halo, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }), spill.strength);
    keep(light);
    model.updateMatrixWorld(true);
    const modelScale = model.getWorldScale(new THREE.Vector3()).x;
    for (const mesh of partsIn(model, spill.material)) {
      mesh.geometry.computeBoundingBox();
      const sprite = new THREE.Sprite(light);
      const centre = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
      // A skinned part moves with its bones, not with its own mesh, so its glow rides the bone that carries it most.
      const holder = carryingBone(mesh) ?? mesh;
      sprite.position.copy(holder.worldToLocal(centre));
      // Sized in the model's own metres, whatever scale the bones carry.
      sprite.scale.setScalar((spill.size * modelScale) / holder.getWorldScale(new THREE.Vector3()).x);
      sprite.renderOrder = AFTER_GLASS;
      holder.add(sprite);
    }
  };
  const haloSprite = (size: number, glowStrength: number, keep: (material: THREE.Material) => void) => {
    halo ??= haloMap();
    const material = glowing(new THREE.SpriteMaterial({
      map: halo, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }), glowStrength);
    keep(material);
    return (holder: THREE.Object3D, at: THREE.Vector3, modelScale: number): void => {
      const sprite = new THREE.Sprite(material);
      sprite.position.copy(at);
      sprite.scale.setScalar((size * modelScale) / holder.getWorldScale(new THREE.Vector3()).x);
      sprite.renderOrder = AFTER_GLASS;
      holder.add(sprite);
    };
  };
  const dressHalos = (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
    if (halos.length === 0) return;
    model.updateMatrixWorld(true);
    const modelScale = model.getWorldScale(new THREE.Vector3()).x;
    for (const { material, bone, size, strength: glowStrength } of halos) {
      const place = haloSprite(size, glowStrength, keep);
      for (const mesh of partsIn(model, material)) {
        for (const { holder, at } of sideCentres(mesh, bone)) place(holder, at, modelScale);
      }
    }
  };
  return { dress, draw, tint };
}

/**
 * Where the part of `mesh` carried most by `bone` sits on each side of the model, in that bone's own space as it was
 * bound, so it's right whatever pose the bones are in now; and that bone.
 */
function sideCentres(mesh: THREE.Mesh, bone: string): { holder: THREE.Object3D; at: THREE.Vector3 }[] {
  const { skeleton, bindMatrix } = mesh as THREE.SkinnedMesh;
  if (!skeleton) {
    console.warn(`no skeleton on ${mesh.name || 'a part'} for a halo on ${bone}`);
    return [];
  }
  const index = skeleton.bones.findIndex((b) => b.name === bone);
  if (index < 0) {
    console.warn(`no bone ${bone} on ${mesh.name || 'a part'} for a halo`);
    return [];
  }
  const [positions, indices, weights] = ['position', 'skinIndex', 'skinWeight'].map((name) => mesh.geometry.getAttribute(name));
  const sums = [new THREE.Vector3(), new THREE.Vector3()];
  const counts = [0, 0];
  const point = new THREE.Vector3();
  for (let v = 0; v < positions!.count; v++) {
    let main = -1;
    let most = 0;
    for (let k = 0; k < indices!.itemSize; k++) {
      if (weights!.getComponent(v, k) > most) [main, most] = [indices!.getComponent(v, k), weights!.getComponent(v, k)];
    }
    if (main !== index) continue;
    point.fromBufferAttribute(positions!, v);
    const side = point.x < 0 ? 0 : 1;
    sums[side]!.add(point);
    counts[side]! += 1;
  }
  const holder = skeleton.bones[index]!;
  const toBone = skeleton.boneInverses[index]!.clone().multiply(bindMatrix);
  return [0, 1].filter((side) => counts[side]! > 0)
    .map((side) => ({ holder, at: sums[side]!.divideScalar(counts[side]!).applyMatrix4(toBone) }));
}

/** The bone that carries most of a skinned part's weight, or null for a part that isn't skinned. */
export function carryingBone(mesh: THREE.Mesh): THREE.Bone | null {
  if (!(mesh as THREE.SkinnedMesh).isSkinnedMesh) return null;
  const { skeleton } = mesh as THREE.SkinnedMesh;
  const indices = mesh.geometry.getAttribute('skinIndex');
  const weights = mesh.geometry.getAttribute('skinWeight');
  if (!indices || !weights) return null;
  const totals = new Map<number, number>();
  for (let v = 0; v < indices.count; v++) {
    for (let k = 0; k < indices.itemSize; k++) {
      const weight = weights.getComponent(v, k);
      if (weight > 0) totals.set(indices.getComponent(v, k), (totals.get(indices.getComponent(v, k)) ?? 0) + weight);
    }
  }
  let best = -1;
  let most = 0;
  for (const [bone, total] of totals) if (total > most) [best, most] = [bone, total];
  return skeleton.bones[best] ?? null;
}
