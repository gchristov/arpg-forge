import * as THREE from 'three';

/**
 * The mounts the EMP cannon can be carried on (`cannon-mount.ts`), each built of simple shapes in U-7's frame metal,
 * in tiles, in a frame on `spine_03` levelled as U-7 stands: x to its left, y up and z ahead; or carried by a bone of
 * its own (`CannonRig.bone`), in that bone's frame.
 */

/** U-7's own materials the mounts are built in: its frame, the frame's joints and its pistons' rods. */
export interface RigMaterials {
  frame: THREE.Material;
  joint: THREE.Material;
  rod: THREE.Material;
}

/** The pod's size, in tiles: its length along its barrels, its width and its height. */
export interface PodSize {
  length: number;
  width: number;
  height: number;
}

/**
 * A mount: its pieces under `root`, and `holder`, where the pod's middle goes, its barrels along the holder's +z.
 * `pose` moves it `raised` of the way from rest to raised and aimed, turned `yaw` about the up axis towards the target,
 * kicked back `recoil` of the way.
 */
export interface CannonRig {
  root: THREE.Object3D;
  holder: THREE.Object3D;
  /** The bone that carries it, if not the one the cannon is worn on. */
  bone?: string;
  pose(raised: number, yaw: number, recoil: number): void;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYLINDER = new THREE.CylinderGeometry(1, 1, 1, 14);
const RING = new THREE.TorusGeometry(1, 0.22, 6, 20);

type Vec = [number, number, number];

function shape(geometry: THREE.BufferGeometry, material: THREE.Material, size: Vec, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0]): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(...size);
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  mesh.castShadow = true;
  return mesh;
}

const box = (material: THREE.Material, size: Vec, at?: Vec, turn?: Vec) => shape(BOX, material, size, at, turn);
/** A round bar `radius` thick and `length` long, along y unless turned. */
const bar = (material: THREE.Material, radius: number, length: number, at?: Vec, turn?: Vec) =>
  shape(CYLINDER, material, [radius, length, radius], at, turn);
/** A pin across, along x. */
const pin = (material: THREE.Material, radius: number, length: number, at?: Vec) => bar(material, radius, length, at, [0, 0, Math.PI / 2]);

const group = (at: Vec = [0, 0, 0], ...children: THREE.Object3D[]): THREE.Group => {
  const made = new THREE.Group();
  made.position.set(...at);
  if (children.length) made.add(...children);
  return made;
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The pod as worn before it had a mount: fixed where `at` and `turn` put it, in the bone's own frame. */
export function fixedRig(at: THREE.Vector3, turn: THREE.Euler): CannonRig {
  const holder = new THREE.Group();
  holder.position.copy(at);
  holder.rotation.copy(turn);
  return { root: holder, holder, pose: () => {} };
}

/** Where the arm's pivot ring sits on the upper back, just inside the left shoulder blade. */
const ARM_PIVOT: Vec = [0.085, 0.06, -0.085];
/** How far the arm leans out towards the shoulder, about its pivot. */
const ARM_LEAN = -0.32;
const ARM_LENGTHS = [0.12, 0.1];
/**
 * The arm's angles about its hinges, each from the last, and the pod's pitch, level forward at 0 and nose up below it:
 * at rest folded low behind the shoulder, the pod lying back; raised above and beside the shoulder, aimed ahead, the pod
 * swinging up over the top on the way.
 */
const ARM_REST = { shoulder: -2.3, elbow: 2.7, pitch: -3.4 };
const ARM_RAISED = { shoulder: 1.2, elbow: -1.8, pitch: -0.04 };
const ARM_RECOIL = { elbow: -0.12, pitch: -0.12, back: 0.035 };

/**
 * An articulated arm from the upper back: a ring pivot, two arm segments with a hinge between, a piston along the
 * first, and the pod on a knuckle at its end, held level and turned to aim whatever the arm's angles.
 */
export function armRig(materials: RigMaterials, pod: PodSize): CannonRig {
  const { frame, joint, rod } = materials;
  const [upper, lower] = ARM_LENGTHS as [number, number];
  const root = group(ARM_PIVOT);
  root.rotation.z = ARM_LEAN;
  root.add(
    shape(RING, joint, [0.032, 0.032, 0.032]),
    bar(frame, 0.024, 0.012, [0, 0, -0.004], [Math.PI / 2, 0, 0]),
  );
  const shoulder = group([0, 0, 0],
    pin(joint, 0.016, 0.036),
    box(frame, [0.022, upper, 0.018], [0, upper / 2, 0]),
    bar(rod, 0.005, upper * 0.75, [0.016, upper * 0.45, 0]),
  );
  const elbow = group([0, upper, 0],
    pin(joint, 0.014, 0.032),
    box(frame, [0.018, lower, 0.016], [0, lower / 2, 0]),
  );
  const wrist = group([0, lower, 0], bar(joint, 0.012, 0.022));
  const holder = group([0, pod.height / 2 + 0.01, pod.length * 0.15]);
  wrist.add(holder);
  elbow.add(wrist);
  shoulder.add(elbow);
  root.add(shoulder);

  const chain = new THREE.Quaternion();
  const aim = new THREE.Quaternion();
  const facing = new THREE.Euler(0, 0, 0, 'YXZ');
  return {
    root,
    holder,
    pose(raised, yaw, recoil) {
      shoulder.rotation.x = lerp(ARM_REST.shoulder, ARM_RAISED.shoulder, raised);
      elbow.rotation.x = lerp(ARM_REST.elbow, ARM_RAISED.elbow, raised) + ARM_RECOIL.elbow * recoil;
      // The pod keeps its own heading, whatever the arm's angles: the chain's turn undone, then the aim.
      chain.copy(root.quaternion).multiply(shoulder.quaternion).multiply(elbow.quaternion).invert();
      facing.set(lerp(ARM_REST.pitch, ARM_RAISED.pitch, raised) + ARM_RECOIL.pitch * recoil, yaw, 0);
      wrist.quaternion.copy(chain).multiply(aim.setFromEuler(facing));
      holder.position.z = pod.length * 0.15 - ARM_RECOIL.back * recoil;
    },
  };
}

/** Where the turret's turntable sits, on top of the left shoulder's plates. */
const TURRET_AT: Vec = [0.15, 0.11, 0];
/** The pod's pitch in its yoke, nose down a little at rest and up a little raised, and how its recoil moves it. */
const TURRET_PITCH = { rest: 0.12, raised: -0.08 };
const TURRET_RECOIL = { pitch: -0.1, back: 0.03 };

/**
 * A turret on the shoulder: a small turntable with a U-shaped yoke on it, the pod held in the yoke on trunnions,
 * turning on the turntable and tilting in the yoke to aim.
 */
export function turretRig(materials: RigMaterials, pod: PodSize): CannonRig {
  const { frame, joint } = materials;
  const inside = pod.width / 2 + 0.006;
  const arms = pod.height / 2 + 0.03;
  const root = group(TURRET_AT,
    bar(frame, 0.04, 0.012, [0, 0.006, 0]),
    shape(RING, joint, [0.04, 0.04, 0.04], [0, 0.012, 0], [Math.PI / 2, 0, 0]),
  );
  const table = group([0, 0.012, 0],
    bar(frame, 0.032, 0.01, [0, 0.005, 0]),
    box(frame, [2 * inside + 0.016, 0.01, 0.024], [0, 0.015, 0]),
    box(frame, [0.008, arms, 0.022], [inside + 0.004, 0.02 + arms / 2, 0]),
    box(frame, [0.008, arms, 0.022], [-inside - 0.004, 0.02 + arms / 2, 0]),
  );
  const trunnions = group([0, 0.02 + arms - 0.012, 0], pin(joint, 0.009, 2 * inside + 0.026));
  const holder = group([0, 0, pod.length * 0.08]);
  trunnions.add(holder);
  table.add(trunnions);
  root.add(table);
  return {
    root,
    holder,
    pose(raised, yaw, recoil) {
      table.rotation.y = yaw;
      trunnions.rotation.x = lerp(TURRET_PITCH.rest, TURRET_PITCH.raised, raised) + TURRET_RECOIL.pitch * recoil;
      holder.position.z = pod.length * 0.08 - TURRET_RECOIL.back * recoil;
    },
  };
}

/** Where the fold-out's hinge sits, high on the upper back by the left shoulder. */
const FOLDOUT_HINGE: Vec = [0.11, 0.13, -0.06];
/**
 * The pod's pitch about its hinge: at rest lying down along the back, its breech at the hinge; raised a full flip up
 * over the shoulder, past pointing back and up, to point ahead. It turns over about its barrels on the way, so it
 * lies with its top outwards at rest and upright raised.
 */
const FOLDOUT_PITCH = { rest: 1.92, raised: 2 * Math.PI - 0.04 };
const FOLDOUT_RECOIL = { pitch: -0.1, back: 0.03 };

/** A fold-out cannon: the pod lying along the upper back on a hinge at its breech, flipping up over the shoulder. */
export function foldoutRig(materials: RigMaterials, pod: PodSize): CannonRig {
  const { frame, joint } = materials;
  const root = group(FOLDOUT_HINGE,
    box(frame, [0.05, 0.035, 0.01], [0, -0.012, -0.002], [-0.35, 0, 0]),
    pin(joint, 0.01, 0.054),
  );
  const turn = group();
  const hinge = group();
  const roll = group([0, 0, 0], box(frame, [0.036, 0.006, 0.04], [0, 0.006, 0.018]));
  const seat: Vec = [0, pod.height / 2 + 0.01, pod.length / 2 + 0.004];
  const holder = group(seat);
  roll.add(holder);
  hinge.add(roll);
  turn.add(hinge);
  root.add(turn);
  return {
    root,
    holder,
    pose(raised, yaw, recoil) {
      turn.rotation.y = yaw;
      hinge.rotation.x = lerp(FOLDOUT_PITCH.rest, FOLDOUT_PITCH.raised, raised) + FOLDOUT_RECOIL.pitch * recoil;
      roll.rotation.z = Math.PI * (1 - raised);
      holder.position.z = seat[2] - FOLDOUT_RECOIL.back * recoil;
    },
  };
}

/**
 * Where the forearm pod sits, in tiles in `lowerarm_l`'s own frame (y along the forearm from the elbow to the wrist,
 * -x its outside, away from the body as the arm hangs and on top as it jabs): its middle `along` the forearm, drawn
 * back at rest, its barrels' end by the fist, and slid forward raised, so they run on past it; `out` off the forearm's
 * line, clear of its skin, with straps round the forearm at `straps`, `strap` across.
 */
const FOREARM = { along: { rest: 0.11, raised: 0.15 }, out: 0.045, straps: [0.06, 0.13], strap: 0.036 };
const FOREARM_RECOIL = { back: 0.025 };

/**
 * The pod strapped along the outside of the left forearm: a cradle between the pod and the arm and two straps round the
 * forearm, all carried by `lowerarm_l`, so it goes where the arm goes; as U-7 jabs it slides forward on its cradle,
 * its barrels out past the fist, and kicks back along the arm.
 */
export function forearmRig(materials: RigMaterials, pod: PodSize): CannonRig {
  const { frame, joint } = materials;
  const root = group([0, 0, 0],
    box(frame, [0.006, pod.length * 0.6, pod.width * 0.7], [-FOREARM.out + 0.002, FOREARM.along.rest, 0]),
    ...FOREARM.straps.map((along) => shape(RING, joint, [FOREARM.strap, FOREARM.strap, FOREARM.strap], [-0.004, along, 0], [Math.PI / 2, 0, 0])),
  );
  // The pod's barrels (the holder's +z) along the forearm towards the fist, its top (+y) facing out.
  const holder = group([-FOREARM.out - pod.height / 2, FOREARM.along.rest, 0]);
  holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0),
  ));
  root.add(holder);
  return {
    root,
    holder,
    bone: 'lowerarm_l',
    pose(raised, _yaw, recoil) {
      holder.position.y = lerp(FOREARM.along.rest, FOREARM.along.raised, raised) - FOREARM_RECOIL.back * recoil;
    },
  };
}
