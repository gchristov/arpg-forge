// U-7: the plain male base body, given the animations the game plays on it, renamed to what the game calls them.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, prune, unpartition } from '@gltf-transform/functions';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const C = 'tools/assets/cache';
const doc = await io.read(`${C}/ubc/Universal Base Characters[Standard]/Base Characters/Godot - UE/Superhero_Male_FullBody.gltf`);
const root = doc.getRoot();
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

/** The game's name for each animation, and the library and name it has there. */
const ANIMATIONS = {
  Idle: 'first/Idle_Loop', Run: 'first/Sprint_Loop', Punch: 'first/Punch_Jab', Shoot_OneHanded: 'first/Spell_Simple_Shoot',
  RecieveHit: 'first/Hit_Chest', Death: 'first/Death01', PistolIdle: 'first/Pistol_Idle_Loop', PunchCross: 'first/Punch_Cross',
  IdleLoop: 'first/Idle_Loop', AimOneHanded: 'first/Spell_Simple_Idle_Loop',
  Sword_Regular_A: 'second/Sword_Regular_A', Sword_Regular_A_Rec: 'second/Sword_Regular_A_Rec',
  Sword_Regular_B: 'second/Sword_Regular_B', Sword_Regular_B_Rec: 'second/Sword_Regular_B_Rec',
  Sword_Regular_C: 'second/Sword_Regular_C', Sword_Regular_Combo: 'second/Sword_Regular_Combo',
  // Its root motion is left behind with the root, as with every animation here: the game moves U-7 itself.
  Sword_Dash: 'second/Sword_Dash_RM',
  Melee_Hook: 'second/Melee_Hook', Melee_Hook_Rec: 'second/Melee_Hook_Rec',
};
for (const [name, from] of Object.entries(ANIMATIONS)) {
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
    const sampler = doc.createAnimationSampler().setInput(s.getInput()).setOutput(output).setInterpolation(s.getInterpolation());
    animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(sampler));
  }
}
for (const { animation } of sources.values()) animation.dispose();
for (const node of root.listNodes()) if (!own.has(node)) node.dispose();
for (const scene of root.listScenes().slice(1)) scene.dispose();
for (const skin of root.listSkins().slice(1)) skin.dispose();
await doc.transform(prune(), unpartition());
const out = `${C}/people/People/u7.glb`;
await io.write(out, doc);
console.log('wrote', out);
