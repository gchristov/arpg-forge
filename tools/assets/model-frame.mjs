import { linear } from './model-parts.mjs';
import { bodyRound, roomAt } from './body-fit.mjs';
import { ball, helix, meshOf, seedOf, tube, turned, turnUpTo } from './shapes.mjs';

// Builds a machine's skeleton into a character: a metal frame along its bones with wires wound round it, seen through
// a see-through body. Each piece hangs off a bone, so it moves with every animation.

/** How many ways round a joint the skin is looked for, to fit the joint's ball inside it. */
const ROUND_WAYS = 8;

const bonesOf = (doc) => new Set(doc.getRoot().listSkins().flatMap((skin) => skin.listJoints()));

/**
 * Runs a rod `width` across (in metres, the same on every bone) along every bone to each child bone, in a new
 * material called `material` of `colour`, with a ball `joint` times as wide at each joint, in its own material called
 * `material` + Joint so it can be painted apart. Bones whose names contain any of `skip` are left bare, except that
 * the bones named in `reach` run a rod to their end bone too, such as a shin that has no foot below it.
 * `wires` winds wires round the rods, each in its own material called Wire.0, Wire.1 and so on, of its `colour`: see
 * `helix` for their shape. A wire with `bones` winds only round the rods of bones whose names contain one of them.
 * `wobble` makes every wire that doesn't set its own uneven, each its own way on each bone. Wires wind no farther out,
 * and joints are no larger, than `fill` of the way to the skin of the body round their bone, so they stay inside
 * however slim it is there.
 */
export function addFrame(doc, { material: name, colour, width, joint = 1.8, skip = [], reach = [], wires = [], wobble = 0, fill = 0.85 }) {
  const metal = (materialName) =>
    doc.createMaterial(materialName).setBaseColorFactor([...linear(colour), 1]).setMetallicFactor(0.9).setRoughnessFactor(0.35);
  const material = metal(name);
  const jointMaterial = metal(`${name}Joint`);
  const wireMaterials = wires.map(({ colour: c }, i) =>
    doc.createMaterial(`Wire.${i}`).setBaseColorFactor([...linear(c), 1]).setRoughnessFactor(0.5));
  const bones = bonesOf(doc);
  const bare = (bone) => skip.some((part) => bone.getName().includes(part));
  let rods = 0;
  for (const bone of bones) {
    if (bare(bone)) continue;
    for (const child of bone.listChildren()) {
      const toEnd = reach.includes(bone.getName()) && child.getName() === `${bone.getName()}_end`;
      if (!bones.has(child) || (bare(child) && !toEnd)) continue;
      const to = child.getTranslation();
      const length = Math.hypot(...to);
      if (length < 1e-6) continue;
      bone.addChild(doc.createNode(`${name}.${bone.getName()}`).setMesh(meshOf(doc, tube(width / 2, length), material)).setRotation(turnUpTo(to)));
      const jointRadius = Math.min((width / 2) * joint, roomRound(skinRound(doc, child)) * fill);
      child.addChild(doc.createNode(`${name}.${child.getName()}.joint`).setMesh(meshOf(doc, ball(jointRadius), jointMaterial)));
      const turn = turnUpTo(to);
      const body = skinRound(doc, bone);
      // Out from the rod at `y` along it and `angle` round, as far as the skin is in the bone's own space.
      const room = (wire) => (y, angle) => {
        if (!body) return Infinity;
        const along = turned(turn, [0, y, 0]);
        return roomAt(body, along[1], turned(turn, [Math.cos(angle), 0, Math.sin(angle)])) * fill - wire.width / 2;
      };
      wires.forEach((wire, i) => {
        if (wire.bones && !wire.bones.some((part) => bone.getName().includes(part))) return;
        const shape = helix({ wobble, ...wire }, length, seedOf(bone.getName()) + i * 7.31, room(wire));
        const node = doc.createNode(`Wire.${i}.${bone.getName()}`).setMesh(meshOf(doc, shape, wireMaterials[i]));
        bone.addChild(node.setRotation(turnUpTo(to)));
      });
      rods++;
    }
  }
  if (rods === 0) throw new Error('no bones to build a frame along');
}

/** The body round `bone`, or nothing for a bone that moves none of the skin. */
function skinRound(doc, bone) {
  try {
    return bodyRound(doc, bone);
  } catch {
    return null;
  }
}

/** How far the skin is from the bone at its start, the nearest way round; as far as can be for no body. */
function roomRound(body) {
  if (!body) return Infinity;
  const ways = Array.from({ length: ROUND_WAYS }, (_, i) => (i / ROUND_WAYS) * Math.PI * 2);
  return Math.min(...ways.map((a) => roomAt(body, 0, [Math.cos(a), 0, Math.sin(a)])));
}
