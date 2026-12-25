// U-7's chrome armoured: its feet (foot-armour.mjs), its legs and waist (leg-armour.mjs) and the rest of it
// (upper-armour.mjs), with their dark walls, rims and panel lines in a material of their own, which the model build
// paints and the game coats apart from the chrome.
import manifest from '../models.json' with { type: 'json' };
import { armouredFeet } from './foot-armour.mjs';
import { armouredLegs } from './leg-armour.mjs';
import { jointPlace } from './robot-feet.mjs';
import { readMesh, writeMesh } from './skinned-mesh.mjs';
import { armouredUpperBody } from './upper-armour.mjs';

const DARK_MATERIAL = 'PlateGap';

/** The bones the model build makes the legs' chrome of (models.json's `split`), above the knee. */
const LEG_CHROME_BONES = ['pelvis', 'thigh_l', 'thigh_r'];

/**
 * The first bone of each of the model build's splits into chrome (models.json's `split`) that the upper body's
 * regions are armoured within: the chest and shoulders, the hands and the forearms' wrist ends, and the face.
 */
const UPPER_CHROME = { chest: ['neck_01'], arms: ['hand_l', 'lowerarm_l'], face: ['Head'] };

/**
 * How far, in metres, a share of skin weight counts for in the model build's split (tools/assets/model-parts.mjs's
 * WEIGHT_SPAN), so a vertex's distance inside a split part is measured as the build measures it.
 */
const WEIGHT_SPAN = 0.1;

/** How close two corners are, in metres, to count as the same point where the mesh is split for its texture. */
const SAME_PLACE = 1e-5;

/**
 * How far inside the part the model build splits off by `rule` (one of models.json's `split`) a vertex lies, in
 * metres, below zero outside it, for a skin whose joints are named `joints`. Only the limits that stay put as points
 * are added are taken, as the armour adds points before the build splits the body.
 */
function splitMargin(rule, joints) {
  const shares = ['front', 'back', 'above', 'below', 'inner', 'outer'].filter((name) => name in rule);
  if (shares.length) throw new Error(`the split of ${rule.bones[0]} moves as points are added: ${shares.join(', ')}`);
  const bones = new Set(rule.bones.map((name) => joints.indexOf(name)));
  const limits = [
    rule.belowHeight !== undefined && (([, y]) => rule.belowHeight - y),
    rule.aboveHeight !== undefined && (([, y]) => y - rule.aboveHeight),
    rule.inFrontOf !== undefined && (([, , z]) => z - rule.inFrontOf),
    rule.withinWidth !== undefined && (([x]) => rule.withinWidth - Math.abs(x)),
    rule.beyondWidth !== undefined && (([x]) => Math.abs(x) - rule.beyondWidth),
  ].filter(Boolean);
  return (v) => {
    const weight = v.JOINTS_0.reduce((sum, j, k) => sum + (bones.has(j) ? v.WEIGHTS_0[k] : 0), 0);
    return Math.min((weight - 0.5) * WEIGHT_SPAN, ...limits.map((limit) => limit(v.POSITION)));
  };
}

/** For each of `UPPER_CHROME`'s regions, how far inside its chrome a vertex lies (see `splitMargin`). */
function upperChrome(joints) {
  const rules = manifest.models.find((model) => model.name === 'hero').split;
  return Object.fromEntries(Object.entries(UPPER_CHROME).map(([region, firstBones]) => {
    const margins = firstBones.map((bone) => {
      const rule = rules.find((r) => r.bones[0] === bone);
      if (!rule) throw new Error(`no split of ${bone} in models.json`);
      return splitMargin(rule, joints);
    });
    return [region, (v) => Math.max(...margins.map((margin) => margin(v)))];
  }));
}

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
  const arms = [-1, 1].map((side) => {
    const name = side > 0 ? 'l' : 'r';
    const [upperarm, lowerarm, hand, knuckle] = ['upperarm', 'lowerarm', 'hand', 'middle_01'].map((bone) => jointPlace(skin, `${bone}_${name}`));
    return { side, upperarm, lowerarm, hand, knuckle };
  });
  const joints = skin.listJoints().map((j) => j.getName());
  const chromeJoints = new Set(LEG_CHROME_BONES.map((name) => joints.indexOf(name)));
  const chrome = (v) => v.JOINTS_0.reduce((sum, j, k) => sum + (chromeJoints.has(j) ? v.WEIGHTS_0[k] : 0), 0);
  const place = (v) => v.POSITION.map((x) => Math.round(x / SAME_PLACE)).join(',');
  const footed = armouredFeet(readMesh(primitive), feet, place);
  const legged = armouredLegs(footed, legs, chrome, place);
  const upper = armouredUpperBody(legged, { arms }, upperChrome(joints), place);
  writeMesh(primitive, upper);
  const indices = primitive.getIndices();
  const dark = [...footed.dark, ...legged.dark, ...upper.dark];
  node.getMesh().addPrimitive(primitive.clone().setMaterial(doc.createMaterial(DARK_MATERIAL))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(dark)).setBuffer(indices.getBuffer())));
}
