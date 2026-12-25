// Unrecalled's look shots, taken with `./tools/browser/shots.sh games/unrecalled/shots.mjs`: U-7 close up from each
// side, its feet, its legs, mid-move, wearing each part, the parts on the floor, and the arena as played on a phone and
// a desktop.
// The format is tools/browser/shot-list.ts's. Page functions run in the page, so each uses only what it's given.

/** Ways U-7 can face, in tiles across the floor: the camera looks down from +x and +y. */
const TOWARDS_CAMERA = [1, 1];
const AWAY = [-1, -1];
const SIDEWAYS = [1, -1];

/** A square view for U-7 close up, and the camera for it: lower and much closer than the game's, U-7 in the middle. */
const CLOSE_VIEW = { width: 900, height: 900 };
const CLOSE_CAMERA = { pitch: 25, closeness: 6, screenOffset: 0 };

/** U-7's middle on screen, `height` tiles up from its feet. */
const hero = (game, height) => game.heroOnScreen(height);

/** U-7's whole height, 1.2 tiles, with room round it. */
const closeCrop = { around: hero, arg: 0.62, width: 520, height: 680 };

/** U-7's legs, from its feet to its waist, close up and drawn twice the size. */
const LEGS_CAMERA = { pitch: 20, closeness: 9 };
const legsCrop = { around: hero, arg: 0.33, width: 360, height: 440 };

const camera = (changes) => ({ run: (game, c) => game.setCamera(c), arg: changes });

/** Shows or hides the HUD, which close-ups leave out. */
const hud = (shown) => ({
  run: (game, on) => {
    for (const id of ['top', 'hud']) document.getElementById(id).style.visibility = on ? '' : 'hidden';
  },
  arg: shown,
});

/** The close-up camera, without the HUD. */
const closeUp = (changes = {}) => [hud(false), camera({ ...CLOSE_CAMERA, ...changes })];

/**
 * U-7 walks back to where it started, then a step towards `direction`, so it ends there facing that way: walking from
 * where it last stood would set it off at an angle.
 */
const face = (direction) => [
  { run: (game, [dx, dy]) => game.send({ type: 'walk', x: window.shotHome.x - dx * 0.3, y: window.shotHome.y - dy * 0.3 }), arg: direction },
  { wait: 0.9 },
  { run: (game, [dx, dy]) => game.send({ type: 'walk', x: window.shotHome.x + dx * 0.3, y: window.shotHome.y + dy * 0.3 }), arg: direction },
  // Long enough for the run to settle into standing.
  { wait: 1 },
];

/** Drops a part two tiles ahead of U-7 and walks over it, putting it on, then turns to `direction`. */
const wear = (part, direction) => [
  { send: { type: 'dropPart', part } },
  { wait: 0.1 },
  {
    run: (game) => {
      const { x, y, facingX, facingY } = game.state.hero;
      const length = Math.hypot(facingX, facingY) || 1;
      game.send({ type: 'walk', x: x + (facingX / length) * 2, y: y + (facingY / length) * 2 });
    },
  },
  { wait: 0.9 },
  ...face(direction),
];

const attack = { send: { type: 'attackNearest' } };

export default {
  page: '/unrecalled/arena/',
  query: 'debug',
  viewport: CLOSE_VIEW,
  ready: () => document.querySelector('#title .go')?.textContent !== 'Loading…',
  start: [
    { run: (game) => game.start() },
    { wait: 0.5 },
    {
      run: (game) => {
        window.shotHome = { x: game.state.hero.x, y: game.state.hero.y };
        window.shotCamera = game.camera();
        // The Tools button and the arena's name, which aren't what the shots are of.
        document.querySelector('.tuning-panels').hidden = true;
        document.getElementById('banner').hidden = true;
      },
    },
  ],
  before: [
    { send: { type: 'takePartsOff' } },
    { send: { type: 'clearFloorParts' } },
    { send: { type: 'clearMachines' } },
    { run: (game) => game.setCamera(window.shotCamera) },
    hud(true),
  ],
  shots: [
    { name: 'hero-front', steps: [...closeUp(), ...face(TOWARDS_CAMERA)], crop: closeCrop },
    { name: 'hero-back', steps: [...closeUp(), ...face(AWAY)], crop: closeCrop },
    { name: 'hero-side', steps: [...closeUp(), ...face(SIDEWAYS)], crop: closeCrop },
    {
      name: 'hero-feet',
      steps: [...closeUp({ pitch: 35, closeness: 8 }), ...face(TOWARDS_CAMERA)],
      crop: { around: hero, arg: 0.1, width: 360, height: 240 },
      upscale: 2,
    },
    { name: 'hero-legs-front', steps: [...closeUp(LEGS_CAMERA), ...face(TOWARDS_CAMERA)], crop: legsCrop, upscale: 2 },
    { name: 'hero-legs-side', steps: [...closeUp(LEGS_CAMERA), ...face(SIDEWAYS)], crop: legsCrop, upscale: 2 },
    {
      name: 'hero-legs-stride',
      steps: [
        ...closeUp(LEGS_CAMERA),
        ...face(SIDEWAYS),
        { run: (game) => game.send({ type: 'walk', x: window.shotHome.x + 3, y: window.shotHome.y - 3 }) },
        { wait: 0.4 },
      ],
      crop: legsCrop,
      upscale: 2,
    },
    {
      name: 'hero-mid-stride',
      steps: [
        ...closeUp(),
        ...face(AWAY),
        { run: (game) => game.send({ type: 'walk', x: window.shotHome.x + 3, y: window.shotHome.y - 3 }) },
        { wait: 0.4 },
      ],
      crop: closeCrop,
    },
    { name: 'hero-mid-punch', steps: [...closeUp(), ...face(SIDEWAYS), attack, { wait: 0.18 }], crop: closeCrop },
    {
      name: 'hero-mid-slam',
      steps: [...closeUp(), ...face(SIDEWAYS), attack, { wait: 0.45 }, attack, { wait: 0.5 }, attack, { wait: 0.45 }],
      crop: closeCrop,
    },
    { name: 'hero-plated', steps: [...closeUp(), ...wear('plating', TOWARDS_CAMERA)], crop: closeCrop },
    { name: 'hero-thrusters', steps: [...closeUp(), ...wear('thrusters', AWAY)], crop: closeCrop },
    {
      name: 'hero-blade',
      steps: [
        ...closeUp(),
        ...wear('plasmaBlade', SIDEWAYS),
        attack, { wait: 0.45 }, attack, { wait: 0.5 }, attack, { wait: 0.2 },
      ],
      crop: closeCrop,
    },
    {
      name: 'floor-parts',
      steps: [
        ...closeUp({ pitch: 45, closeness: 2.2 }),
        ...face(AWAY), { send: { type: 'dropPart', part: 'plating' } },
        ...face(SIDEWAYS), { send: { type: 'dropPart', part: 'thrusters' } },
        ...face([-1, 1]), { send: { type: 'dropPart', part: 'plasmaBlade' } },
        ...face(TOWARDS_CAMERA),
      ],
    },
    { name: 'arena-phone', viewport: { width: 390, height: 844 }, steps: [...face(TOWARDS_CAMERA), { wait: 1 }] },
    { name: 'arena-desktop', viewport: { width: 1440, height: 900 }, steps: [...face(TOWARDS_CAMERA), { wait: 1 }] },
  ],
};
