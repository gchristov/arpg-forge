// U-7: the plain male base body with smooth robot feet (robot-feet.mjs) given a boot's details (foot-details.mjs),
// given the animations the game plays on it, renamed to what the game calls them.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, prune, unpartition } from '@gltf-transform/functions';
import { addFootDetails } from './foot-details.mjs';
import { makeRobotFeet } from './robot-feet.mjs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const C = 'tools/assets/cache';
const doc = await io.read(`${C}/ubc/Universal Base Characters[Standard]/Base Characters/Godot - UE/Superhero_Male_FullBody.gltf`);
const root = doc.getRoot();
addFootDetails(doc, makeRobotFeet(doc, 'MI_Superhero_Male'));
const own = new Set(root.listNodes());
const byName = new Map([...own].map((n) => [n.getName(), n]));
// The first animation library, converted from its Unreal Engine rig, and the second, published on the same rig.
const LIBRARIES = {
  first: `${C}/ual-ue.glb`,
  second: `${C}/animations2/Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb`,
};
// The libraries' rigs are shorter than the body, so their pelvis moves are scaled to the body's height, or the feet sink.
const restHeight = (d) => d.getRoot().listNodes().find((n) => n.getName() === 'pelvis').getTranslation()[2];
// Standing, the libraries' poses put the toes a little below the ground; this lifts the body clear of it, in metres.
const TOE_CLEARANCE = 0.02;
const bodyHeight = restHeight(doc);
const sources = new Map();
for (const [library, path] of Object.entries(LIBRARIES)) {
  const source = await io.read(path);
  const pelvisScale = bodyHeight / restHeight(source);
  const before = new Set(root.listAnimations());
  mergeDocuments(doc, source);
  for (const animation of root.listAnimations()) if (!before.has(animation)) sources.set(`${library}/${animation.getName()}`, { animation, pelvisScale });
}

/**
 * The game's name for each animation, and the library and name it has there; or that and the seconds to keep of it
 * (`start` to `end`), for a clip the game plays only a part of.
 */
const ANIMATIONS = {
  Idle: 'first/Idle_Loop', Run: 'first/Sprint_Loop', Punch: 'first/Punch_Jab', RecieveHit: 'first/Hit_Chest',
  Death: 'first/Death01', AimOneHanded: 'first/Spell_Simple_Idle_Loop',
  // The palm blast's cast, whole: the left arm already out at the shot, kicking back a little and pushing out again.
  Spell_Simple_Shoot: 'first/Spell_Simple_Shoot',
  Sword_Regular_A: 'second/Sword_Regular_A', Sword_Regular_A_Rec: 'second/Sword_Regular_A_Rec',
  Sword_Regular_B: 'second/Sword_Regular_B', Sword_Regular_B_Rec: 'second/Sword_Regular_B_Rec',
  Sword_Regular_C: 'second/Sword_Regular_C', Melee_Hook: 'second/Melee_Hook', Melee_Hook_Rec: 'second/Melee_Hook_Rec',
  // Ground punches, cut down to the strike: the landing's crouch, the left hand furthest down a little before halfway;
  // and the planting's reach forward and down, the right hand furthest down about three quarters through.
  NinjaJump_Land: { from: 'second/NinjaJump_Land', start: 0, end: 0.6 },
  Farm_PlantSeed: { from: 'second/Farm_PlantSeed', start: 0.5, end: 1.8 },
  // The same two whole, as their library has them, to compare on the look bench.
  NinjaJump_Land_Full: 'second/NinjaJump_Land', Farm_PlantSeed_Full: 'second/Farm_PlantSeed',
};

/** Linear in-between of two keyframes' values, `t` of the way, quaternions kept whole. */
function between(a, b, t, quaternion) {
  const sign = quaternion && a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1;
  const v = a.map((x, i) => x + (sign * b[i] - x) * t);
  if (!quaternion) return v;
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

/** Keyframes from `start` to `end` seconds, starting at 0, their ends in between keyframes as needed. */
function trimmed(times, values, start, end, quaternion) {
  const size = values.length / times.length;
  const at = (k) => Array.from(values.slice(k * size, (k + 1) * size));
  const valueAt = (t) => {
    let k = 0;
    while (k < times.length - 1 && times[k + 1] <= t) k++;
    if (k === times.length - 1 || t <= times[k]) return at(k);
    return between(at(k), at(k + 1), (t - times[k]) / (times[k + 1] - times[k]), quaternion);
  };
  const kept = [[0, valueAt(start)]];
  times.forEach((t, k) => { if (t > start && t < end) kept.push([t - start, at(k)]); });
  kept.push([end - start, valueAt(end)]);
  return { times: new Float32Array(kept.map(([t]) => t)), values: new Float32Array(kept.flatMap(([, v]) => v)) };
}

for (const [name, kept] of Object.entries(ANIMATIONS)) {
  const { from, start, end } = typeof kept === 'string' ? { from: kept } : kept;
  if (!sources.has(from)) throw new Error(`the animation libraries have no ${from}`);
  const { animation: source, pelvisScale } = sources.get(from);
  const animation = doc.createAnimation(name);
  for (const channel of source.listChannels()) {
    const target = byName.get(channel.getTargetNode()?.getName());
    const path = channel.getTargetPath();
    // Bones turn; only the pelvis moves, so the body bobs and falls without sliding away from its place.
    if (!target || !(path === 'rotation' || (path === 'translation' && target.getName() === 'pelvis'))) continue;
    const s = channel.getSampler();
    let output = s.getOutput();
    if (path === 'translation') {
      // Its third value is the pelvis's height above the ground.
      output = output.clone().setArray(output.getArray().map((v, i) => v * pelvisScale + (i % 3 === 2 ? TOE_CLEARANCE : 0)));
    }
    let input = s.getInput();
    if (start !== undefined) {
      if (s.getInterpolation() === 'CUBICSPLINE') throw new Error(`${from} can't be trimmed: its keyframes are cubic splines`);
      const part = trimmed(s.getInput().getArray(), output.getArray(), start, end, path === 'rotation');
      input = doc.createAccessor().setType('SCALAR').setArray(part.times).setBuffer(s.getInput().getBuffer());
      output = doc.createAccessor().setType(output.getType()).setArray(part.values).setBuffer(output.getBuffer());
    }
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation(s.getInterpolation());
    animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(sampler));
  }
}
for (const { animation } of sources.values()) animation.dispose();
for (const node of root.listNodes()) if (!own.has(node)) node.dispose();
for (const scene of root.listScenes().slice(1)) scene.dispose();
for (const skin of root.listSkins().slice(1)) skin.dispose();
await doc.transform(prune(), unpartition());
// joints.py makes its last changes with Blender, writing People/u7.glb (see make.sh).
const out = `${C}/people/u7-assembled.glb`;
await io.write(out, doc);
console.log('wrote', out);
