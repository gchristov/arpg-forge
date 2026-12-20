import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ModelLibrary } from '../../../engine/render/models';
import heroUrl from '../art/models/hero.glb?url';
import mannequinUrl from './models/mannequin.glb?url';
import { carryClip, inPlace } from './carry-clip';

/** U-7's name for each clip, and the pack's. */
const CLIPS: ReadonlyArray<{ name: string; source: string }> = [
  { name: 'Sword_Regular_A', source: 'Sword_Regular_A' },
  { name: 'Sword_Regular_A_Rec', source: 'Sword_Regular_A_Rec' },
  { name: 'Sword_Regular_B', source: 'Sword_Regular_B' },
  { name: 'Sword_Regular_B_Rec', source: 'Sword_Regular_B_Rec' },
  { name: 'Sword_Regular_C', source: 'Sword_Regular_C' },
  { name: 'Sword_Regular_Combo', source: 'Sword_Regular_Combo' },
  { name: 'Sword_Dash', source: 'Sword_Dash_RM' },
  { name: 'Melee_Hook', source: 'Melee_Hook' },
  { name: 'Melee_Hook_Rec', source: 'Melee_Hook_Rec' },
];
/** What `art/people/u7.mjs` lifts U-7 by, in metres, so a clip carried here stands as it will once built in. */
const TOE_CLEARANCE = 0.02;
const APART = 0.6;

const query = new URLSearchParams(location.search);
const only = query.get('clip');
const at = query.has('at') ? Number(query.get('at')) : undefined;
const turn = THREE.MathUtils.degToRad(Number(query.get('turn') ?? 30));

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setScissorTest(true);
const room = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const models = new ModelLibrary();
await models.load({ hero: heroUrl, mannequin: mannequinUrl });
const hero = models.get('hero')!;
const mannequin = models.get('mannequin')!;

interface Cell {
  element: HTMLElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  mixers: THREE.AnimationMixer[];
}

function figure(name: string, clip: THREE.AnimationClip, x: number, scene: THREE.Scene): THREE.AnimationMixer {
  const model = models.instantiate(name)!;
  model.position.x = x;
  model.rotation.y = turn;
  scene.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip).play();
  if (at !== undefined) {
    action.time = at * clip.duration;
    action.paused = true;
  }
  mixer.update(0);
  return mixer;
}

function cell(name: string, source: string): Cell | undefined {
  const sourceClip = mannequin.animations.find((c) => c.name === source);
  if (!sourceClip) return undefined;
  // U-7's own clip once hero.glb is built with it; until then, carried over from the pack as the build will.
  const own = hero.animations.find((c) => c.name === name);
  const heroClip = own ?? carryClip(sourceClip, mannequin.scene, hero.scene, TOE_CLEARANCE);

  const scene = new THREE.Scene();
  scene.environment = room;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshStandardMaterial({ color: 0x4a4f56 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const mixers = [figure('hero', heroClip, -APART, scene), figure('mannequin', inPlace(sourceClip), APART, scene)];
  const camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 50);
  camera.position.set(0, 1.4, 5.4);
  camera.lookAt(0, 0.85, 0);

  const element = document.createElement('div');
  element.className = 'cell';
  element.innerHTML = `<div class="name"></div><div class="who"><span></span><span></span></div>`;
  element.querySelector('.name')!.textContent = `${name} (${sourceClip.duration.toFixed(2)} s)`;
  const [left, right] = element.querySelectorAll('.who span');
  left!.textContent = own ? 'U-7, from hero.glb' : 'U-7, carried over here';
  right!.textContent = `mannequin, ${source}`;
  document.querySelector('#cells')!.append(element);
  return { element, scene, camera, mixers };
}

document.querySelector('#cells')!.classList.toggle('single', only !== null);
const cells = CLIPS.filter((c) => !only || c.name === only || c.source === only).flatMap((c) => cell(c.name, c.source) ?? []);

let last = 0;
renderer.setAnimationLoop((time) => {
  const dt = last ? Math.min((time - last) / 1000, 0.1) : 0;
  last = time;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.floor(width * renderer.getPixelRatio()) || canvas.height !== Math.floor(height * renderer.getPixelRatio())) {
    renderer.setSize(width, height, false);
  }
  renderer.setClearColor(0x000000, 0);
  renderer.setScissor(0, 0, width, height);
  renderer.clear();
  for (const { element, scene, camera, mixers } of cells) {
    for (const mixer of mixers) mixer.update(dt);
    const rect = element.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > height || rect.right < 0 || rect.left > width) continue;
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    const bottom = height - rect.bottom;
    renderer.setViewport(rect.left, bottom, rect.width, rect.height);
    renderer.setScissor(rect.left, bottom, rect.width, rect.height);
    renderer.render(scene, camera);
  }
});
