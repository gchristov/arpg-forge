import * as THREE from 'three';
import { CoatedMaterials, coatUniforms, restingPoints, setRestingPoints, type ArmourCoatLook, type CoatUniforms } from './armour-coat';
import { partsIn } from './part-twins';
import { armourAfter, wearMarksOf, type WearMarks } from './plating-wear';

/**
 * How U-7's plating looks on it: its parts in `materials` (its chrome) coated in armour (`armour-coat.ts`) while it's
 * worn, easing on over `seconds` and off over `offSeconds`, so a break shows little of the coat halfway; it gleams in
 * `gleam.colour` at `strength` as it goes on or is made whole, fading over `seconds`. The gaps between its armour
 * plates (`gaps.materials`) take a coat of their own, in `gaps.colour` lit faintly in `gaps.glow` at `glowStrength`,
 * so the plates still read apart under the dark coat.
 */
export interface PlatingArmourLook extends ArmourCoatLook {
  materials: string[];
  gaps: { materials: string[]; colour: number; glow: number; glowStrength: number };
  seconds: number;
  offSeconds: number;
  gleam: { colour: number; strength: number; seconds: number };
}

/**
 * U-7's plating, as the outfit it changes: `dress` lays the coat over a model's chrome, off to start with, and `draw`
 * each frame eases it on while plating is worn and off once it isn't, worn by how much of it is `left` (1 whole,
 * towards 0 broken), and gleaming as it goes on or is made whole (`gleam`). As it eases off, it keeps the wear it last
 * had, and `broke` wears it right through, so a coat broken in one blow still goes cracked. The coat's metalness,
 * roughness and rim are read from `look` each frame, so they can be tuned live.
 */
export function platingArmour(look: PlatingArmourLook) {
  const coated = new CoatedMaterials();
  const coats = new Set<CoatUniforms>();
  const marks: WearMarks = { wear: 0, flake: 0, crackWidth: look.cracks.width[0] };
  const gleamColour = new THREE.Color(look.gleam.colour);
  let armour = 0;
  let gleaming = 0;

  const dress = (model: THREE.Object3D): void => {
    const [chrome, gaps] = [look.materials, look.gaps.materials].map((names) => names.flatMap((name) => partsIn(model, name)));
    if (chrome!.length === 0) return;
    // One bounds for both, so the cracks run on across the gaps.
    const bounds = new THREE.Box3();
    for (const mesh of [...chrome!, ...gaps!]) bounds.union(new THREE.Box3().setFromArray(setRestingPoints(mesh, () => restingPoints(model, mesh))));
    const gapUniforms = coatUniforms({ ...look, colour: look.gaps.colour }, bounds);
    gapUniforms.coatShine.value.set(look.gaps.glow).multiplyScalar(look.gaps.glowStrength);
    for (const [meshes, uniforms] of [[chrome!, coatUniforms(look, bounds)], [gaps!, gapUniforms]] as const) {
      if (meshes.length === 0) continue;
      coats.add(uniforms);
      const materials = new Set(meshes.map((mesh) => mesh.material as THREE.Material));
      for (const material of materials) coated.add(material, uniforms);
      const [first] = materials;
      first!.addEventListener('dispose', () => coats.delete(uniforms));
      put(uniforms);
    }
  };

  const put = (uniforms: CoatUniforms): void => {
    uniforms.coatArmour.value = armour;
    uniforms.coatWear.value = marks.wear;
    uniforms.coatFlake.value = marks.flake;
    uniforms.coatCrackWidth.value = marks.crackWidth;
    uniforms.coatGleam.value.copy(gleamColour).multiplyScalar(gleaming * look.gleam.strength);
    uniforms.coatMetalness.value = look.metalness;
    uniforms.coatRoughness.value = look.roughness;
    uniforms.coatRim.value.set(look.rim.colour).multiplyScalar(look.rim.strength);
  };

  const gleam = (): void => {
    gleaming = 1;
  };

  const broke = (): void => {
    wearMarksOf(0, look.cracks, marks);
  };

  const draw = (worn: boolean, left: number, frameSeconds: number): void => {
    armour = armourAfter(armour, worn, frameSeconds, worn ? look.seconds : look.offSeconds);
    gleaming = Math.max(0, gleaming - frameSeconds / look.gleam.seconds);
    if (worn) wearMarksOf(left, look.cracks, marks);
    coated.keep();
    for (const uniforms of coats) put(uniforms);
  };

  return { dress, draw, gleam, broke };
}
