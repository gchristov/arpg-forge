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

/**
 * Clips joined from parts of others: each part `from` a library clip's `start` to `end` seconds, stretched to last
 * `seconds` if given, starting `blend` seconds after the part before ends, the pose easing from one to the other in
 * between; and with `hand`, the bones it matches posed as its clip has them at `at`, from the second part on.
 */
const JOINED = {
  // The palm blast: from standing, the left hand lifted quickly to the jab's guard by the chin and held there a moment
  // as it charges, then thrust out as the jab's fist is, at 0.41 s, and held out a moment; open flat throughout, the
  // palm forward, as the spell's cast holds it.
  PalmBlast: {
    parts: [
      { from: 'first/Idle_Loop', start: 0, end: 0 },
      { from: 'first/Punch_Jab', start: 0, end: 0.135, seconds: 0.2, blend: 0.12 },
      { from: 'first/Punch_Jab', start: 0.135, end: 0.5 },
    ],
    hand: { from: 'first/Spell_Simple_Shoot', at: 0.1, bones: /^(hand|thumb_\d+|index_\d+|middle_\d+|ring_\d+|pinky_\d+)_l$/ },
  },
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

/** A library clip by its library and name, and how much its pelvis moves are scaled. */
function sourceOf(from) {
  if (!sources.has(from)) throw new Error(`the animation libraries have no ${from}`);
  return sources.get(from);
}

/**
 * The channels the game keeps of a clip, each with the bone it turns or moves, its keyframes' times and values and how
 * they're interpolated: bones turn; only the pelvis moves, so the body bobs and falls without sliding away from its
 * place.
 */
function keptChannels(from) {
  const { animation, pelvisScale } = sourceOf(from);
  return animation.listChannels().flatMap((channel) => {
    const target = byName.get(channel.getTargetNode()?.getName());
    const path = channel.getTargetPath();
    if (!target || !(path === 'rotation' || (path === 'translation' && target.getName() === 'pelvis'))) return [];
    const s = channel.getSampler();
    let values = s.getOutput().getArray();
    // The pelvis's third value is its height above the ground.
    if (path === 'translation') values = values.map((v, i) => v * pelvisScale + (i % 3 === 2 ? TOE_CLEARANCE : 0));
    return [{ target, path, times: s.getInput().getArray(), values, interpolation: s.getInterpolation(), type: s.getOutput().getType() }];
  });
}

function addChannel(animation, target, path, type, interpolation, times, values) {
  const buffer = root.listBuffers()[0];
  const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer);
  const output = doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer);
  const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation(interpolation);
  animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(sampler));
}

for (const [name, kept] of Object.entries(ANIMATIONS)) {
  const { from, start, end } = typeof kept === 'string' ? { from: kept } : kept;
  const animation = doc.createAnimation(name);
  for (const c of keptChannels(from)) {
    if (start === undefined) {
      addChannel(animation, c.target, c.path, c.type, c.interpolation, c.times, c.values);
      continue;
    }
    if (c.interpolation === 'CUBICSPLINE') throw new Error(`${from} can't be trimmed: its keyframes are cubic splines`);
    const part = trimmed(c.times, c.values, start, end, c.path === 'rotation');
    addChannel(animation, c.target, c.path, c.type, c.interpolation, part.times, part.values);
  }
}

for (const [name, { parts, hand }] of Object.entries(JOINED)) {
  const animation = doc.createAnimation(name);
  // Each bone's channel, keyframes added part by part; a bone a part doesn't move holds its rest pose through it.
  const joined = new Map();
  const handPose = new Map(keptChannels(hand.from).filter((c) => hand.bones.test(c.target.getName())).map((c) => {
    const one = trimmed(c.times, c.values, hand.at, hand.at, c.path === 'rotation');
    return [`${c.target.getName()}:${c.path}`, Array.from(one.values.slice(0, one.values.length / 2))];
  }));
  let ends = 0;
  parts.forEach(({ from, start, end, seconds = end - start, blend = 0 }, n) => {
    const begins = n === 0 ? 0 : ends + blend;
    const stretch = end > start ? seconds / (end - start) : 0;
    const channels = new Map(keptChannels(from).map((c) => [`${c.target.getName()}:${c.path}`, c]));
    for (const key of new Set([...channels.keys(), ...joined.keys()])) {
      const c = channels.get(key);
      if (c?.interpolation === 'CUBICSPLINE') throw new Error(`${from} can't be joined: its keyframes are cubic splines`);
      const [bone, path] = key.split(':');
      const target = byName.get(bone);
      const rest = path === 'rotation' ? target.getRotation() : target.getTranslation();
      const part = c ? trimmed(c.times, c.values, start, end, path === 'rotation') : { times: [0, end - start], values: [...rest, ...rest] };
      const size = part.values.length / part.times.length;
      let channel = joined.get(key);
      if (!channel) {
        channel = { target, path, type: path === 'rotation' ? 'VEC4' : 'VEC3', times: [], values: [] };
        joined.set(key, channel);
        // A bone first moved in a later part holds its rest pose until then.
        if (n > 0) channel.times.push(0), channel.values.push(...rest);
      }
      const pose = n > 0 ? handPose.get(key) : undefined;
      part.times.forEach((t, k) => {
        const at = begins + t * stretch;
        // A part straight after the one before starts where that one ends.
        if (channel.times.length && at <= channel.times.at(-1) + 1e-6) return;
        channel.times.push(at);
        channel.values.push(...(pose ?? Array.from(part.values.slice(k * size, (k + 1) * size))));
      });
    }
    ends = begins + seconds;
  });
  for (const c of joined.values()) addChannel(animation, c.target, c.path, c.type, 'LINEAR', c.times, c.values);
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
