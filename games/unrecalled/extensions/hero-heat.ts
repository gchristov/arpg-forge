import * as THREE from 'three';
import { easeTowards } from '../play/ease-towards';
import { heatColour, type HeatColours } from './heat-colour';
import { partsIn } from './part-twins';

/**
 * How U-7 shows the heat of its core as its energy drains, for the look only; read each frame, so it can be tuned live:
 *
 * - `colours`: its core's colour from full to empty (`heat-colour.ts`), which its core, brain and eyes glow in.
 * - `ease`: the seconds the look takes to go from cool to empty, so a hit's cost warms it rather than jumping.
 * - `joints`: its parts in `materials`, such as the joints of its frame and the seams along its shell, glowing faintly
 *   in the core's colour from `from` heat up, to `strength` when empty.
 * - `light`: the light its core throws round it through the light map, `radius` tiles round, in the core's colour,
 *   growing to `strength` as it heats, while its own cool light (the engine's viewer light) dims by up to `coolDims`.
 */
export interface HeroHeatLook {
  colours: HeatColours;
  ease: number;
  joints: { materials: string[]; from: number; strength: number };
  light: { radius: number; strength: number; coolDims: number };
}

type Glow = (x: number, y: number, radius: number, colour: number, intensity: number) => void;

/**
 * U-7 heating up: `dress` finds the parts of its model that glow at the joints, and `draw` each frame eases the heat it
 * shows towards `heat` (0 full, 1 empty), tints its core's glow (`tint`, `core-glow.ts`), lights its joints and throws
 * its warm light on the floor round (`x`, `y`) at `lit` (its core's brightness, out while it's down). It gives back how
 * much of U-7's cool light to keep.
 */
export function heroHeat(look: HeroHeatLook, core: { tint(colour: number): void }) {
  const joints: THREE.MeshStandardMaterial[] = [];
  let shown = 0;
  /** The colour and strength the joints glow at now, to touch them only on a change. */
  let jointColour = -1;
  let jointGlow = -1;
  const dress = (model: THREE.Object3D): void => {
    for (const name of look.joints.materials) {
      for (const mesh of partsIn(model, name)) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        if (!joints.includes(material)) joints.push(material);
      }
    }
    jointColour = -1;
  };
  const showJoints = (colour: number, glow: number): void => {
    if (colour === jointColour && glow === jointGlow) return;
    jointColour = colour;
    jointGlow = glow;
    for (const material of joints) {
      material.emissive.setHex(colour);
      material.emissiveIntensity = glow;
    }
  };
  const draw = (heat: number, x: number, y: number, lit: number, frameSeconds: number, glow: Glow): number => {
    shown = easeTowards(shown, heat, frameSeconds, look.ease);
    const colour = heatColour(look.colours, shown);
    core.tint(colour);
    const { joints: joint, light } = look;
    const hot = Math.max(0, (shown - joint.from) / (1 - joint.from));
    showJoints(colour, hot * joint.strength * lit);
    if (shown > 0 && lit > 0) glow(x, y, light.radius, colour, light.strength * shown * lit);
    return 1 - light.coolDims * shown;
  };
  return { dress, draw };
}
