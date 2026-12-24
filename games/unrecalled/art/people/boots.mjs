// Puts U-7's boots on (boot.mjs): cuts its bare feet and ankles off, fits each boot's cuff round the bottom of its
// glass leg, and skins the boot to its skeleton: the sole and toe to the foot, bending at the ball, and the upper
// blending into the leg up to the cuff, which moves with the glass it holds, so the glass never shows outside it.
import { compactPrimitive } from '@gltf-transform/functions';
import { cutAlong } from '../../../../tools/assets/triangle-cut.mjs';
import { CUFF, RIM, bootShape } from './boot.mjs';

/** In metres: the bare legs are cut off just under the rim, so none of the glass inside the boot pokes through it. */
const FEET_TOP = RIM - 0.01;
/** In metres: the heights the cuff is fitted round the glass at, from where the legs are cut off to over the rim. */
const SECTIONS = [FEET_TOP, (FEET_TOP + RIM) / 2, RIM, RIM + 0.01];
/** In metres: how far out from the glass the cuff stands, so the glass doesn't poke through it. */
const GAP = 0.004;
/**
 * The frame the model build winds round the calf bone after this (`frame` in models.json): how far its wires reach
 * from the bone, in metres, and how much the build slims the leg first (`slim`), pulling the cuff in with it but not
 * the wires. The cuff holds them too, or the thickest pokes out through it on the inside of the ankle.
 */
const FRAME = { reach: 0.034, slim: 0.15 };
/** Points round the circle the frame's wires fill, as the cuff is fitted round them. */
const FRAME_POINTS = 16;
/** In metres, round the ball of the foot, front to back: where the toe goes over from the foot's skin to the ball's. */
const TOE_BEND = { from: -0.02, to: 0.01 };
/** In metres: the heights over which the boot goes over from the foot's skin to the leg's, fully the leg's at the cuff. */
const LEG = { from: 0.105, to: RIM - CUFF };
/** The materials of the boot, painted U-7's chrome by the model build, and of its band and studs, as the seams are. */
const MATERIALS = { boot: 'Shoes', band: 'Seam', studs: 'Stud' };

const height = (position, v) => position.getElement(v, [])[1];
const smoothstep = (from, to, x) => {
  const s = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

/** Where a bone sits in the body's bind pose, from its inverse bind matrix (a turn and a move). */
function placeOf(inverseBind) {
  const m = inverseBind;
  const t = [m[12], m[13], m[14]];
  // The turn's inverse is its transpose.
  return [0, 1, 2].map((k) => -(m[k * 4] * t[0] + m[k * 4 + 1] * t[1] + m[k * 4 + 2] * t[2]));
}

/** The places where the edges of `primitive`'s triangles cross each of `heights`. */
function sectionsOf(primitive, heights) {
  const position = primitive.getAttribute('POSITION');
  const indices = primitive.getIndices().getArray();
  const crossings = [];
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [position.getElement(indices[t + k], []), position.getElement(indices[t + ((k + 1) % 3)], [])];
      for (const h of heights) {
        if ((a[1] - h) * (b[1] - h) >= 0) continue;
        const along = (h - a[1]) / (b[1] - a[1]);
        crossings.push(a.map((x, i) => x + (b[i] - x) * along));
      }
    }
  }
  return crossings;
}

/** The places round the frame's wires at each of `SECTIONS`, round the calf bone from `knee` down to `ankle`. */
function frameAround(knee, ankle) {
  const reach = FRAME.reach / (1 - FRAME.slim);
  return SECTIONS.flatMap((h) => {
    const along = (h - knee[1]) / (ankle[1] - knee[1]);
    const [x, z] = [knee[0] + (ankle[0] - knee[0]) * along, knee[2] + (ankle[2] - knee[2]) * along];
    return Array.from({ length: FRAME_POINTS }, (_, i) => {
      const a = (i / FRAME_POINTS) * Math.PI * 2;
      return [x + Math.cos(a) * reach, h, z + Math.sin(a) * reach];
    });
  });
}

/**
 * The outline the cuff on the left (`side` 1) or right (-1) is fitted to, mirrored onto the left: an ellipse round the
 * glass's `crossings` on that side and the frame `inside` it, with the gap round it.
 */
function outlineOf(crossings, inside, side) {
  const outline = [...crossings.filter(([x]) => Math.sign(x) === side), ...inside].map(([x, , z]) => [x * side, z]);
  const [xs, zs] = [outline.map(([x]) => x), outline.map(([, z]) => z)];
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const middle = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const half = [(maxX - minX) / 2, (maxZ - minZ) / 2];
  // Grown until the ellipse holds all the glass, which is squarer than an ellipse fitted inside its bounds.
  const grow = Math.max(...outline.map(([x, z]) => Math.hypot((x - middle[0]) / half[0], (z - middle[1]) / half[1])));
  return { middle, half: half.map((h) => h * grow + GAP) };
}

/** Blends skins, each `[{ joints, weights }, share]`, keeping the four strongest bones. */
function blend(...skins) {
  const mixed = new Map();
  for (const [{ joints, weights }, share] of skins) {
    joints.forEach((joint, k) => mixed.set(joint, (mixed.get(joint) ?? 0) + weights[k] * share));
  }
  const strongest = [...mixed].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = strongest.reduce((sum, [, w]) => sum + w, 0);
  while (strongest.length < 4) strongest.push([0, 0]);
  return { joints: strongest.map(([joint]) => joint), weights: strongest.map(([, w]) => w / total) };
}

const bone = (joint) => ({ joints: [joint, 0, 0, 0], weights: [1, 0, 0, 0] });

/**
 * Puts the boots on the body in `doc`, whose nodes are `own`: cuts the bare feet and ankles off, so nothing pokes
 * through, builds the boots round its glass legs and binds them to its skeleton, adding their node to `own`.
 */
export function wearBoots(doc, own) {
  const root = doc.getRoot();
  const skin = root.listSkins()[0];
  const jointIndex = new Map(skin.listJoints().map((joint, i) => [joint.getName(), i]));
  const boneAt = (name) => placeOf(skin.getInverseBindMatrices().getElement(jointIndex.get(name), []));
  const crossings = [];
  const glass = [];
  let like = null;
  for (const primitive of [...own].flatMap((node) => node.getMesh()?.listPrimitives() ?? [])) {
    crossings.push(...sectionsOf(primitive, SECTIONS));
    const { inside: kept } = cutAlong(primitive, (v) => height(primitive.getAttribute('POSITION'), v) - FEET_TOP);
    primitive.getIndices().setArray(new Uint32Array(kept));
    // Without the feet's vertices, so the shares of the body the model build splits by are of the body as it's drawn.
    compactPrimitive(primitive);
    // The glass the cuff holds, so the cuff takes its skin, not the skin of the foot cut off below.
    const [position, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((s) => primitive.getAttribute(s));
    if (!joints) continue;
    like ??= primitive;
    for (const v of new Set(primitive.getIndices().getArray())) {
      const at = position.getElement(v, []);
      if (at[1] < FEET_TOP + 0.02) glass.push({ at, joints: joints.getElement(v, []), weights: weights.getElement(v, []) });
    }
  }

  const parts = { boot: [], band: [], studs: [] };
  for (const [side, name] of [[1, 'l'], [-1, 'r']]) {
    const shape = bootShape(outlineOf(crossings, frameAround(boneAt(`calf_${name}`), boneAt(`foot_${name}`)), side));
    const [foot, ball] = [jointIndex.get(`foot_${name}`), jointIndex.get(`ball_${name}`)];
    const ballZ = boneAt(`ball_${name}`)[2];
    const ours = glass.filter(({ at: [x] }) => Math.sign(x) === side);
    const skinAt = ([x, y, z]) => {
      const toe = smoothstep(TOE_BEND.from, TOE_BEND.to, z - ballZ);
      const leg = smoothstep(LEG.from, LEG.to, y);
      const away = ({ at }) => Math.hypot(at[0] - x, at[2] - z);
      const nearest = ours.reduce((best, g) => (away(g) < away(best) ? g : best));
      return blend([bone(foot), (1 - toe) * (1 - leg)], [bone(ball), toe * (1 - leg)], [nearest, leg]);
    };
    for (const [key, { positions, normals, indices }] of Object.entries(shape)) {
      const mirror = (values) => values.map((value, i) => (i % 3 === 0 ? value * side : value));
      // Mirrored, the right boot's faces turn round, so they're wound the other way to face out.
      const wound = side > 0 ? indices : indices.map((_, i) => indices[i - (i % 3) + [0, 2, 1][i % 3]]);
      parts[key].push({ positions: mirror(positions), normals: mirror(normals), indices: wound, skinAt });
    }
  }

  const mesh = doc.createMesh('Boots');
  for (const [key, sides] of Object.entries(parts)) mesh.addPrimitive(primitiveOf(doc, like, sides, doc.createMaterial(MATERIALS[key])));
  const node = doc.createNode('Boots').setMesh(mesh).setSkin(skin);
  root.listScenes()[0].addChild(node);
  own.add(node);
}

/** The pieces `sides` as one primitive in `material`, skinned to the body as `like` is. */
function primitiveOf(doc, like, sides, material) {
  const [positions, normals, joints, weights, indices] = [[], [], [], [], []];
  for (const side of sides) {
    const start = positions.length / 3;
    positions.push(...side.positions);
    normals.push(...side.normals);
    for (let v = 0; v < side.positions.length; v += 3) {
      const skin = side.skinAt(side.positions.slice(v, v + 3));
      joints.push(...skin.joints);
      weights.push(...skin.weights);
    }
    indices.push(...side.indices.map((v) => v + start));
  }
  const buffer = like.getAttribute('POSITION').getBuffer();
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const Joints = like.getAttribute('JOINTS_0').getArray().constructor;
  return doc.createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
    .setAttribute('JOINTS_0', accessor('VEC4', new Joints(joints)))
    .setAttribute('WEIGHTS_0', accessor('VEC4', new Float32Array(weights)))
    .setIndices(accessor('SCALAR', new Uint32Array(indices)))
    .setMaterial(material);
}
