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
 *
 * `dress` adds the glow to a model; `draw` each frame fades every glow it added out while the one wearing it is dead,
 * and back in when they get up, and says how bright it is now, from 0 to 1, for the light they carry to follow.
 */
export function coreGlow({ materials, colour, strength, spill, lit: selfLit = [] }: {
  materials: string[];
  colour: number;
  strength: number;
  spill?: { material: string; size: number; strength: number };
  lit?: string[];
}) {
  /** Each glow added, and its colour at full brightness, until the figure wearing it is gone and it's disposed. */
  const glows = new Map<THREE.MeshBasicMaterial | THREE.SpriteMaterial, THREE.Color>();
  /** Each part glowing by its own light, and how strongly it glows at full brightness. */
  const ownGlows = new Map<THREE.MeshStandardMaterial, number>();
  let lit = 1;
  const glowing = <M extends THREE.MeshBasicMaterial | THREE.SpriteMaterial>(material: M): M => {
    glows.set(material, material.color.clone());
    material.addEventListener('dispose', () => glows.delete(material));
    material.color.multiplyScalar(lit);
    return material;
  };
  const draw = (dead: boolean, frameSeconds: number): number => {
    const level = glowAfter(lit, dead, frameSeconds);
    if (level === lit) return lit;
    lit = level;
    for (const [material, full] of glows) material.color.copy(full).multiplyScalar(lit);
    for (const [material, full] of ownGlows) material.emissiveIntensity = full * lit;
    return lit;
  };
  const dressSelfLit = (model: THREE.Object3D): void => {
    for (const mesh of selfLit.flatMap((name) => partsIn(model, name))) {
      mesh.castShadow = false;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (ownGlows.has(material)) continue;
      ownGlows.set(material, material.emissiveIntensity);
      material.addEventListener('dispose', () => ownGlows.delete(material));
      material.emissiveIntensity *= lit;
    }
  };
  const dress = (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
    dressSelfLit(model);
    const meshes = materials.flatMap((name) => partsIn(model, name));
    if (meshes.length === 0) return;
    const glow = glowing(new THREE.MeshBasicMaterial({
      color: new THREE.Color(colour).multiplyScalar(strength),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    keep(glow);
    for (const mesh of meshes) {
      const twin = addTwin(mesh, glow);
      twin.castShadow = false;
      twin.renderOrder = AFTER_GLASS;
    }
    if (!spill) return;
    halo ??= haloMap();
    const light = glowing(new THREE.SpriteMaterial({
      map: halo, color: new THREE.Color(colour).multiplyScalar(spill.strength),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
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
  return { dress, draw };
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
