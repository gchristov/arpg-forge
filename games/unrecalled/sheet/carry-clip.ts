import * as THREE from 'three';

/**
 * Plays an animation made for one rig on another with the same bone names, the way `art/people/u7.mjs` gives U-7 the
 * animation libraries' clips: every bone turns as in the source; only the pelvis moves, scaled to the body's height and
 * lifted `toeClearance` clear of the ground. Bones the source holds at rest the whole clip carry its rest turn, since
 * the built source has those channels dropped and the target's own rest differs a little.
 */
export function carryClip(clip: THREE.AnimationClip, source: THREE.Object3D, target: THREE.Object3D, toeClearance: number): THREE.AnimationClip {
  const sourceBones = bonesByName(source);
  const targetBones = bonesByName(target);
  const sourcePelvis = sourceBones.get('pelvis');
  const targetPelvis = targetBones.get('pelvis');
  if (!sourcePelvis || !targetPelvis) throw new Error('both rigs need a pelvis');
  // The pelvis's third value is its height above the ground.
  const scale = targetPelvis.position.z / sourcePelvis.position.z;
  const tracks = new Map(clip.tracks.map((t) => [t.name, t]));
  const carried: THREE.KeyframeTrack[] = [];
  for (const [name, bone] of sourceBones) {
    if (!targetBones.has(name)) continue;
    carried.push(tracks.get(`${name}.quaternion`)?.clone() ?? new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0], bone.quaternion.toArray()));
    if (name !== 'pelvis') continue;
    const position = tracks.get(`${name}.position`)?.clone() ?? new THREE.VectorKeyframeTrack(`${name}.position`, [0], bone.position.toArray());
    position.values = position.values.map((v, i) => v * scale + (i % 3 === 2 ? toeClearance : 0));
    carried.push(position);
  }
  return new THREE.AnimationClip(clip.name, clip.duration, carried);
}

/** The clip without the root's moves, so a figure plays it on the spot. */
export function inPlace(clip: THREE.AnimationClip): THREE.AnimationClip {
  return new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.filter((t) => t.name !== 'root.position'));
}

function bonesByName(root: THREE.Object3D): Map<string, THREE.Object3D> {
  const bones = new Map<string, THREE.Object3D>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone && !bones.has(o.name)) bones.set(o.name, o);
  });
  return bones;
}
