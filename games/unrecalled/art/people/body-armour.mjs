// U-7's chrome armoured: its feet (foot-armour.mjs) and its legs (leg-armour.mjs), with their dark walls, rims and
// panel lines in a material of their own, which the model build paints and the game coats apart from the chrome.
import { armouredFeet } from './foot-armour.mjs';
import { armouredLegs } from './leg-armour.mjs';
import { jointPlace } from './robot-feet.mjs';
import { readMesh, writeMesh } from './skinned-mesh.mjs';

const DARK_MATERIAL = 'PlateGap';

/** The bones the model build makes the legs' chrome of (models.json's `split`), above the knee. */
const LEG_CHROME_BONES = ['pelvis', 'thigh_l', 'thigh_r'];

/** How close two corners are, in metres, to count as the same point where the mesh is split for its texture. */
const SAME_PLACE = 1e-5;

/**
 * Armours the skinned body `primitive`, drawn by `node`, whose feet have the frames `feet` (see foot-armour.mjs), and
 * adds a primitive of its dark triangles to the node's mesh.
 */
export function addArmour(doc, { primitive, node, feet }) {
  const skin = node.getSkin();
  const legs = [-1, 1].map((side) => {
    const name = side > 0 ? 'l' : 'r';
    return { side, hip: jointPlace(skin, `thigh_${name}`), knee: jointPlace(skin, `calf_${name}`) };
  });
  const joints = skin.listJoints().map((j) => j.getName());
  const chromeJoints = new Set(LEG_CHROME_BONES.map((name) => joints.indexOf(name)));
  const chrome = (v) => v.JOINTS_0.reduce((sum, j, k) => sum + (chromeJoints.has(j) ? v.WEIGHTS_0[k] : 0), 0);
  const place = (v) => v.POSITION.map((x) => Math.round(x / SAME_PLACE)).join(',');
  const footed = armouredFeet(readMesh(primitive), feet, place);
  const legged = armouredLegs(footed, legs, chrome, place);
  writeMesh(primitive, legged);
  const indices = primitive.getIndices();
  node.getMesh().addPrimitive(primitive.clone().setMaterial(doc.createMaterial(DARK_MATERIAL))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array([...footed.dark, ...legged.dark])).setBuffer(indices.getBuffer())));
}
