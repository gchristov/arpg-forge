import * as THREE from 'three';
import type { SimEvent } from '../rules/state';
import type { cannonMuzzle } from './cannon-muzzle';
import { armRig, fixedRig, foldoutRig, turretRig, type CannonRig, type PodSize, type RigMaterials } from './cannon-rigs';
import { EMP_SIGNALS } from './emp-cannon';

/** The ways the EMP cannon can be mounted on U-7, being tried side by side; `fixed` is the pod held still. */
export const EMP_MOUNTS = ['arm', 'turret', 'foldout', 'fixed'] as const;
export type EmpMount = (typeof EMP_MOUNTS)[number];

/**
 * How the mounted cannon moves as it fires, in seconds: up in `raise`, held up until `holdUntil`, then easing back to
 * rest over `settle`; kicked back as it's up, the kick taking `kick` and dying away over `kickFade`; turned towards
 * the target at most `mostYaw` radians either way. `level` turns `spine_03`'s frame about its x to level it as U-7
 * stands; `materials` are U-7's own the mounts are built in.
 */
export interface CannonMountLook {
  raise: number;
  holdUntil: number;
  settle: number;
  kick: number;
  kickFade: number;
  mostYaw: number;
  level: number;
  materials: { frame: string; joint: string; rod: string };
}

/**
 * The EMP cannon U-7 wears, on the mount `mount` says, switchable live: `dressWorn` (the worn prop's `dress`) builds
 * every mount round the pod as it's put on, the prop's own size, turn and offset kept as the `fixed` mount's; `react`
 * hears the cannon fire, and `draw` each frame swings the mount up towards the way it fired and back to rest, or holds
 * it `held` of the way up while it isn't firing. `find` is the muzzle's, wherever the mount has it.
 */
export function cannonMount(look: CannonMountLook, muzzle: ReturnType<typeof cannonMuzzle>) {
  let rigs: Record<EmpMount, CannonRig> | null = null;
  let pod: THREE.Object3D | null = null;
  let levelled: THREE.Object3D | null = null;
  let shown: EmpMount | null = null;
  let firing = -1;
  const way = new THREE.Vector3();
  const local = new THREE.Vector3();
  let aimed = false;
  const turn = new THREE.Quaternion();

  const mounting = {
    mount: EMP_MOUNTS[0] as EmpMount,

    dressWorn(prop: THREE.Object3D, keep: (material: THREE.Material) => void): void {
      const bone = prop.parent!;
      const tilesToBone = 1 / bone.getWorldScale(new THREE.Vector3()).x;
      const podTiles = prop.scale.x / tilesToBone;
      const fixedAt = prop.position.clone().divideScalar(tilesToBone);
      const fixedTurn = prop.rotation.clone();
      pod = new THREE.Group();
      pod.add(...prop.children);
      pod.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(pod).getSize(new THREE.Vector3()).multiplyScalar(podTiles);
      pod.scale.setScalar(podTiles);
      // The prop becomes the mounts' root, in tiles along the bone's own axes.
      prop.position.set(0, 0, 0);
      prop.rotation.set(0, 0, 0);
      prop.scale.setScalar(tilesToBone);
      levelled = new THREE.Group();
      levelled.rotation.x = look.level;
      const materials = materialsFor(bone, look.materials, keep);
      const podSize: PodSize = { length: size.z, width: size.x, height: size.y };
      rigs = {
        arm: armRig(materials, podSize),
        turret: turretRig(materials, podSize),
        foldout: foldoutRig(materials, podSize),
        fixed: fixedRig(fixedAt, fixedTurn),
      };
      for (const [name, rig] of Object.entries(rigs)) {
        (name === 'fixed' ? prop : levelled).add(rig.root);
        rig.pose(0, 0, 0);
      }
      prop.add(levelled);
      shown = null;
      muzzle.dressWorn(pod);
    },

    react(events: SimEvent[]): void {
      for (const e of events) {
        if (e.type === 'Signal' && e.name === EMP_SIGNALS.fired) mounting.fire(e.dirX ?? 0, e.dirY ?? 0);
      }
    },

    /** Plays the firing motion, aimed along the ground at (`dirX`, `dirY`), or straight ahead for none. */
    fire(dirX = 0, dirY = 0): void {
      firing = 0;
      aimed = dirX !== 0 || dirY !== 0;
      way.set(dirX, 0, dirY);
    },

    draw(frameSeconds: number, held = 0): void {
      if (!rigs || !pod || !levelled?.parent) return;
      if (shown !== mounting.mount) show(mounting.mount);
      let raised = held;
      let recoil = 0;
      if (firing >= 0) {
        firing += frameSeconds;
        raised = raisedAt(firing);
        recoil = recoilAt(firing);
        if (firing > look.holdUntil + look.settle) firing = -1;
      }
      rigs[mounting.mount].pose(raised, aimed && firing >= 0 ? yawTowards() * raised : 0, recoil);
    },

    find: muzzle.find,
  };

  function show(mount: EmpMount): void {
    shown = mount;
    for (const [name, rig] of Object.entries(rigs!)) rig.root.visible = name === mount;
    rigs![mount].holder.add(pod!);
  }

  /** The way it fired, about the levelled frame's up axis, from straight ahead. */
  function yawTowards(): number {
    local.copy(way).applyQuaternion(levelled!.getWorldQuaternion(turn).invert());
    return THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -look.mostYaw, look.mostYaw);
  }

  function raisedAt(t: number): number {
    if (t < look.raise) return 1 - (1 - t / look.raise) ** 3;
    if (t < look.holdUntil) return 1;
    const back = Math.min(1, (t - look.holdUntil) / look.settle);
    return 1 - back * back * (3 - 2 * back);
  }

  function recoilAt(t: number): number {
    const since = t - look.raise;
    if (since < 0) return 0;
    if (since < look.kick) return since / look.kick;
    return Math.max(0, 1 - (since - look.kick) / look.kickFade) ** 2;
  }

  return mounting;
}

/**
 * U-7's own materials by name, found on the model the bone is in, so the mounts flash and fade with it; any missing is
 * a plain metal of the mount's own.
 */
function materialsFor(bone: THREE.Object3D, names: CannonMountLook['materials'], keep: (material: THREE.Material) => void): RigMaterials {
  const found = (name: string): THREE.Material => {
    for (let o: THREE.Object3D | null = bone; o; o = o.parent) {
      let material: THREE.Material | null = null;
      o.traverse((m) => {
        if (!material && m instanceof THREE.Mesh && (m.material as THREE.Material).name === name) material = m.material as THREE.Material;
      });
      if (material) return material;
    }
    const plain = new THREE.MeshStandardMaterial({ color: 0x5a616a, metalness: 1, roughness: 0.2 });
    keep(plain);
    return plain;
  };
  return { frame: found(names.frame), joint: found(names.joint), rod: found(names.rod) };
}
