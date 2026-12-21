import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { carryClip, inPlace } from './carry-clip';

/** root → pelvis → spine_01 (and, on the source only, a tail), with the pelvis at this height. */
function rig(pelvisHeight: number, extra?: string): THREE.Object3D {
  const root = Object.assign(new THREE.Bone(), { name: 'root' });
  const pelvis = Object.assign(new THREE.Bone(), { name: 'pelvis' });
  pelvis.position.set(0, 0, pelvisHeight);
  const spine = Object.assign(new THREE.Bone(), { name: 'spine_01' });
  spine.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3);
  root.add(pelvis);
  pelvis.add(spine);
  if (extra) pelvis.add(Object.assign(new THREE.Bone(), { name: extra }));
  return root;
}

const pelvisTrack = (values: number[]) => new THREE.VectorKeyframeTrack('pelvis.position', [0, 1], values);
const turn = new THREE.QuaternionKeyframeTrack('pelvis.quaternion', [0, 1], [0, 0, 0, 1, 0, 0.6, 0, 0.8]);
const rootMotion = new THREE.VectorKeyframeTrack('root.position', [0, 1], [0, 0, 0, 0, 0, 3]);

describe('carrying a clip to another rig', () => {
  const clip = new THREE.AnimationClip('Swing', 1, [pelvisTrack([0, 0, 1, 0.1, 0, 0.5]), turn, rootMotion]);
  const carried = carryClip(clip, rig(1, 'tail'), rig(2), 0.02);
  const track = (name: string) => carried.tracks.find((t) => t.name === name);

  it("scales the pelvis's moves to the target's height and lifts it clear of the ground", () => {
    const values = Array.from(track('pelvis.position')!.values);
    [0, 0, 2.02, 0.2, 0, 1.02].forEach((v, i) => expect(values[i]).toBeCloseTo(v, 5));
  });

  it("keeps the source's turns, and holds bones it never moves at the source's rest turn", () => {
    expect(Array.from(track('pelvis.quaternion')!.values)).toEqual(Array.from(turn.values));
    const spine = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3);
    const held = Array.from(track('spine_01.quaternion')!.values);
    spine.toArray().forEach((v, i) => expect(held[i]).toBeCloseTo(v, 6));
  });

  it('leaves the root where it is and skips bones the target lacks', () => {
    expect(track('root.position')).toBeUndefined();
    expect(track('tail.quaternion')).toBeUndefined();
    expect(carried.duration).toBe(1);
  });

  it('plays the source on the spot without its root motion', () => {
    expect(inPlace(clip).tracks.map((t) => t.name)).toEqual(['pelvis.position', 'pelvis.quaternion']);
  });
});
