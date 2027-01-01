// Where a weapon held along a forearm is at moments of a model's clips, for an attack's reach in a game's rules.
//
// Usage: node tools/assets/weapon-reach.mjs <model.glb> <height> <elbow bone> <hand bone> <from> <length> <clip>:<share>[:<lean>]...
// e.g.   node tools/assets/weapon-reach.mjs games/unrecalled/art/models/mech-stan.glb 2.4 LowerArmR PalmIR 0.45 1.35 Punch:0.62:0.45
//
// The model is scaled to stand `height` tiles tall at rest, as the engine draws it. The weapon runs from `from` of the
// way from the elbow bone to the hand bone, along that line, `length` tiles past the hand, as a blade is drawn out of
// a forearm. For each clip, at `share` of the way through it, the whole model leaning forward from its feet by `lean`
// radians if given (as a game leans it into a blow), it prints where the weapon's tip, its base and the hand are: how
// far ahead of the model's middle (along +z, the way a glTF model faces), to its side (+x, its left) and how high, in
// tiles.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const [path, height, elbowName, handName, from, length, ...moments] = process.argv.slice(2);
if (!moments.length) {
  console.error('Usage: node tools/assets/weapon-reach.mjs <model.glb> <height> <elbow> <hand> <from> <length> <clip>:<share>...');
  process.exit(1);
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(path);
// Textures need a browser to decode, and where the bones are doesn't depend on them.
for (const texture of doc.getRoot().listTextures()) texture.dispose();
for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
const glb = await io.writeBinary(doc);

const gltf = await new Promise((resolve, reject) =>
  new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', resolve, reject),
);
const model = gltf.scene;
model.updateMatrixWorld(true);
model.scale.setScalar(Number(height) / new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y);

const mixer = new THREE.AnimationMixer(model);
const bone = (name) => {
  const found = model.getObjectByName(name);
  if (!found) throw new Error(`no bone ${name}`);
  return found;
};
const at = (o) => o.getWorldPosition(new THREE.Vector3());
const show = (v) => `ahead ${v.z.toFixed(3)}, side ${v.x.toFixed(3)}, up ${v.y.toFixed(3)}`;

for (const moment of moments) {
  const [clipName, share, lean = '0'] = moment.split(':');
  const clip = gltf.animations.find((c) => c.name === clipName);
  if (!clip) throw new Error(`no clip ${clipName}`);
  mixer.stopAllAction();
  mixer.clipAction(clip).play();
  mixer.setTime(clip.duration * Number(share));
  model.rotation.x = Number(lean);
  model.updateMatrixWorld(true);
  const elbow = at(bone(elbowName));
  const hand = at(bone(handName));
  const way = hand.clone().sub(elbow);
  const arm = way.length();
  way.normalize();
  const base = elbow.clone().addScaledVector(way, arm * Number(from));
  const tip = base.clone().addScaledVector(way, arm * (1 - Number(from)) + Number(length));
  console.log(`${clipName} at ${share} (${(clip.duration * Number(share)).toFixed(3)} s of ${clip.duration.toFixed(3)} s), leaning ${lean}`);
  console.log(`  tip  ${show(tip)}`);
  console.log(`  base ${show(base)}`);
  console.log(`  hand ${show(hand)}`);
}
