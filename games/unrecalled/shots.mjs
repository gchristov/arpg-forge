// Unrecalled's look shots, taken with `./tools/browser/shots.sh games/unrecalled/shots.mjs`: U-7 close up from each
// side, its feet, its legs, its torso, arms and head, mid-move, wearing each part, the palm blast's charge, bolt and
// burst and the machines it stuns, the parts on the floor, the arena as played on a phone and a desktop, U-7 warm and
// overheated, the HUD with U-7 overheated and low, metal shards off machines punched and knocked down, a sentry crashed to the floor, a wreck and the ally Linking onto it raises, the tracker mid wind-up from the front and the side, slashing,
// each cut landing on U-7,
// called, scanning U-7, leaping and stalking, the lancer from the front, side and back, winding up its charge, charging
// and hopping back, its butt and kick landing on U-7, the armoured crawler from the front, side and back, its turret
// turned round behind it, mid-stride and beside the tracker and U-7, and wrecks shorting out from where their bodies lie.
// The format is tools/browser/shot-list.ts's. Page functions run in the page, so each uses only what it's given.

/** Ways U-7 can face, in tiles across the floor: the camera looks down from +x and +y. */
const TOWARDS_CAMERA = [1, 1];
const AWAY = [-1, -1];
const SIDEWAYS = [1, -1];
/** Across the screen the other way, clear of the cache beside U-7's start. */
const OTHER_SIDE = [-1, 1];

/** A square view for U-7 close up, and the camera for it: lower and much closer than the game's, U-7 in the middle. */
const CLOSE_VIEW = { width: 900, height: 900 };
const CLOSE_CAMERA = { pitch: 25, closeness: 6, screenOffset: 0 };

/** U-7's middle on screen, `height` tiles up from its feet. */
const hero = (game, height) => game.heroOnScreen(height);

/** The HUD laid out for touch, its buttons ringed round Attack, as on a phone. */
const touch = { run: () => (document.body.dataset.controls = 'touch') };

/** U-7's whole height, 1.2 tiles, with room round it. */
const closeCrop = { around: hero, arg: 0.62, width: 520, height: 680 };

/** U-7's legs, from its feet to its waist, close up and drawn twice the size. */
const LEGS_CAMERA = { pitch: 20, closeness: 9 };
const legsCrop = { around: hero, arg: 0.33, width: 360, height: 440 };

/** U-7's torso, from its hips to its collar, its arms and its head, close up and drawn twice the size. */
const TORSO_CAMERA = { pitch: 20, closeness: 9 };
const TORSO_HEIGHT = 0.82;
const torsoCrop = { around: hero, arg: TORSO_HEIGHT, width: 400, height: 420 };
const HEAD_CAMERA = { pitch: 15, closeness: 16 };
const HEAD_HEIGHT = 1.12;
const headCrop = { around: hero, arg: HEAD_HEIGHT, width: 300, height: 300 };

const camera = (changes) => ({ run: (game, c) => game.setCamera(c), arg: changes });

/**
 * Frames U-7 `height` tiles up from its feet in the middle of the view, for close-ups of its upper body that the
 * camera, framing its feet, would otherwise leave above the top.
 */
const frameAt = (height) => [
  {
    run: (game, h) => {
      const { y } = game.heroOnScreen(h);
      game.setCamera({ screenOffset: game.camera().screenOffset - (y - window.innerHeight / 2) });
    },
    arg: height,
  },
  { wait: 0.5 },
];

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

/**
 * Brings `count` standing machines of `kind` from their crowds to stand in a row in front of U-7, held where they are,
 * as the arena has no button that adds machines.
 */
const bring = (kind, count) => [
  { send: { type: 'arenaSwitch', name: 'machinesFight', on: false } },
  { wait: 0.1 },
  {
    run: (game, [k, n]) => {
      const { hero, levels, levelId } = game.state;
      const length = Math.hypot(hero.facingX, hero.facingY) || 1;
      const [fx, fy] = [hero.facingX / length, hero.facingY / length];
      const machines = levels[levelId].enemies.filter((e) => !e.dead && e.kind === k).slice(0, n);
      machines.forEach((e, i) => {
        const side = (i - (n - 1) / 2) * 0.9;
        e.x = e.prevX = hero.x + fx * 2 - fy * side;
        e.y = e.prevY = hero.y + fy * 2 + fx * side;
      });
    },
    arg: [kind, count],
  },
  { wait: 0.3 },
];

/** Brings a machine of `kind` in front of U-7, down to a sliver of health, and knocks it down, leaving its wreck. */
const wrecked = (kind) => [
  ...bring(kind, 1),
  {
    run: (game, k) => {
      const { hero, levels, levelId } = game.state;
      const near = levels[levelId].enemies.filter((e) => !e.dead && e.kind === k)
        .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))[0];
      near.hp = 1;
    },
    arg: kind,
  },
  { send: { type: 'attackNearest' } },
  { wait: 1.2 },
];

/**
 * Waits for a wreck's death clip to end, then has every wreck short out each frame, by making the page's random numbers
 * come round a short cycle that passes the wrecks' chance to spark.
 */
const shorting = [
  { wait: 1.5 },
  {
    run: () => {
      const cycle = [0, 0.15, 0.4, 0.6, 0.85, 0.3];
      let k = 0;
      Math.random = () => cycle[k++ % cycle.length];
    },
  },
  { wait: 0.4 },
];

/**
 * A tracker called, alone, across the screen from U-7, which can't die, held still past the flash it arrives in, the
 * camera as `changes` says and the HUD hidden.
 */
const calledTracker = (changes) => [
  { send: { type: 'resetCrowds' } },
  ...closeUp(changes), ...face(SIDEWAYS),
  { send: { type: 'arenaSwitch', name: 'heroDeathless', on: true } },
  { send: { type: 'arenaSwitch', name: 'machinesFight', on: false } },
  { wait: 0.1 },
  { send: { type: 'callHunter', kind: 'tracker' } },
  { wait: 1 },
];

/**
 * U-7 facing `direction`, close up, and a tracker called and put `distance` tiles in front of it, facing it, its leap
 * held off, let loose to cut at it at once: its run's first cut, or its second with `thrust`.
 */
const trackerInFront = (direction, distance = 1.5, thrust = false) => [
  ...closeUp({ pitch: 40, closeness: 2.4 }), ...face(direction),
  { send: { type: 'arenaSwitch', name: 'heroDeathless', on: true } },
  { send: { type: 'arenaSwitch', name: 'machinesFight', on: false } },
  { send: { type: 'callHunter', kind: 'tracker' } },
  // Past the flash it arrives in.
  { wait: 1 },
  {
    run: (game, { distance, thrust }) => {
      const { hero, levels, levelId } = game.state;
      const enemies = levels[levelId].enemies;
      const tracker = enemies.find((e) => e.kind === 'tracker');
      const length = Math.hypot(hero.facingX, hero.facingY) || 1;
      tracker.x = tracker.prevX = hero.x + (hero.facingX / length) * distance;
      tracker.y = tracker.prevY = hero.y + (hero.facingY / length) * distance;
      Object.assign(tracker, { facingX: -hero.facingX / length, facingY: -hero.facingY / length, attackCooldown: 0 });
      Object.assign(tracker.memory, { leapCooldown: 60, comboBlows: thrust ? 1 : 0 });
    },
    arg: { distance, thrust },
  },
  { send: { type: 'arenaSwitch', name: 'machinesFight', on: true } },
];

/**
 * U-7 facing `direction`, and a lancer called and put `distance` tiles in front of it, facing it, held still unless
 * `fights`, the camera as `changes` says, with `memory` set in its memory, such as its charge and hop held off.
 */
const lancerInFront = (direction, distance, fights, changes = { pitch: 40, closeness: 2.4 }, memory = {}) => [
  ...closeUp(changes), ...face(direction),
  { send: { type: 'arenaSwitch', name: 'heroDeathless', on: true } },
  { send: { type: 'arenaSwitch', name: 'machinesFight', on: false } },
  { send: { type: 'callHunter', kind: 'lancer' } },
  // Past the flash it arrives in.
  { wait: 1 },
  {
    run: (game, { distance, memory }) => {
      const { hero, levels, levelId } = game.state;
      const lancer = levels[levelId].enemies.find((e) => e.kind === 'lancer');
      const length = Math.hypot(hero.facingX, hero.facingY) || 1;
      lancer.x = lancer.prevX = hero.x + (hero.facingX / length) * distance;
      lancer.y = lancer.prevY = hero.y + (hero.facingY / length) * distance;
      Object.assign(lancer, { facingX: -hero.facingX / length, facingY: -hero.facingY / length, attackCooldown: 0 });
      Object.assign(lancer.memory, memory);
    },
    arg: { distance, memory },
  },
  ...(fights ? [{ send: { type: 'arenaSwitch', name: 'machinesFight', on: true } }] : [{ wait: 0.3 }]),
];

/** Close to the lancer held in front of U-7, low enough to see its back and face. */
const LANCER_CAMERA = { pitch: 30, closeness: 2.8, screenOffset: 120 };

/**
 * A lancer let loose `distance` tiles in front of U-7, seen from the side, its charge and hop held off so it strikes at
 * once: its run's first blow, the butt, or its second, the kick, with `kick`; taken as the blow lands.
 */
const lancerStrikes = (distance, kick) => [
  ...lancerInFront(SIDEWAYS, distance, true, LANCER_CAMERA, { chargeCooldown: 60, hopCooldown: 60, comboBlows: kick ? 1 : 0 }),
  { wait: 0.45 },
];

/** Far enough back to take in the armoured crawler whole, two and a half times U-7's height, with U-7 by it. */
const CRAWLER_CAMERA = { pitch: 35, closeness: 1, screenOffset: 60 };

/**
 * U-7 facing `direction`, the camera as `changes` says, and an armoured crawler called and put `distance` tiles in
 * front of it, facing U-7, or facing away from it with `away`, held still unless `fights`. Its body is held to the way
 * it's put facing with `still`, its turn speed stopped for the shot: held machines otherwise come round to U-7. Its own
 * turn speed is put back first, as another shot may have stopped it.
 */
const crawlerInFront = (direction, distance, { fights = false, away = false, still = false, changes = CRAWLER_CAMERA } = {}) => [
  // Out in the open middle of the arena, with room all round for the crawler, U-7's start kept to go back to.
  {
    run: (game) => {
      window.startHome ??= window.shotHome;
      window.shotHome = { x: 31.5, y: 24.5 };
      Object.assign(game.state.hero, { x: 31.5, y: 24.5, prevX: 31.5, prevY: 24.5, path: null });
    },
  },
  { run: (game) => Object.assign(game.state.rules.enemies.armouredCrawler, { turnSpeed: window.crawlerTurnSpeed ??= game.state.rules.enemies.armouredCrawler.turnSpeed }) },
  { send: { type: 'resetCrowds' } },
  ...closeUp(changes), ...face(direction),
  { send: { type: 'arenaSwitch', name: 'heroDeathless', on: true } },
  { send: { type: 'arenaSwitch', name: 'machinesFight', on: false } },
  { send: { type: 'callHunter', kind: 'armouredCrawler' } },
  // Past the flash it arrives in.
  { wait: 1 },
  {
    run: (game, { distance, away, still }) => {
      const { hero, levels, levelId, rules } = game.state;
      const crawler = levels[levelId].enemies.find((e) => e.kind === 'armouredCrawler');
      const length = Math.hypot(hero.facingX, hero.facingY) || 1;
      const [fx, fy] = [hero.facingX / length, hero.facingY / length];
      crawler.x = crawler.prevX = hero.x + fx * distance;
      crawler.y = crawler.prevY = hero.y + fy * distance;
      Object.assign(crawler, { facingX: away ? fx : -fx, facingY: away ? fy : -fy });
      if (still) rules.enemies.armouredCrawler.turnSpeed = 1e-6;
    },
    arg: { distance, away, still },
  },
  ...(fights ? [{ send: { type: 'arenaSwitch', name: 'machinesFight', on: true } }] : [{ wait: 0.3 }]),
];

/** A tracker called, then let loose, leaping at U-7 at once from where it came in. */
const leapingTracker = [...calledTracker({ pitch: 45, closeness: 1.5 }), { send: { type: 'arenaSwitch', name: 'machinesFight', on: true } }];

/** Brings a machine of `kind` in front of U-7 and punches it `times` times, each press once the last has landed. */
const punched = (kind, times) => [
  ...bring(kind, 1),
  ...Array.from({ length: times }, () => [attack, { wait: 0.35 }]).flat(),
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

/** Sets U-7's energy to `share` of full, overheated at nothing, as if it had fought that hard. */
const energyAt = (share) => ({
  run: (game, s) => {
    const { energy } = game.state.game;
    energy.energy = energy.maxEnergy * s;
    energy.overheated = s === 0;
  },
  arg: share,
});

/** U-7's integrity, its health, down to `share` of its most. */
const integrityAt = (share) => ({ run: (game, s) => (game.state.hero.hp = game.state.hero.maxHp * s), arg: share });

export default {
  page: '/unrecalled/arena/',
  viewport: CLOSE_VIEW,
  ready: () => document.querySelector('#title .go')?.textContent !== 'Loading…',
  start: [
    { run: (game) => game.start() },
    { wait: 0.5 },
    {
      run: (game) => {
        window.shotHome = { x: game.state.hero.x, y: game.state.hero.y };
        window.shotCamera = game.camera();
        window.shotControls = document.body.dataset.controls;
        // The Tools button and the arena's name, which aren't what the shots are of.
        document.querySelector('.tuning-panels').hidden = true;
        document.getElementById('banner').hidden = true;
      },
    },
  ],
  before: [
    { send: { type: 'takePartsOff' } },
    { send: { type: 'clearFloorParts' } },
    { send: { type: 'resetCrowds' } },
    { send: { type: 'refillEnergy' } },
    integrityAt(1),
    { send: { type: 'arenaSwitch', name: 'machinesFight', on: true } },
    { run: (game) => game.setCamera(window.shotCamera) },
    { run: () => (document.body.dataset.controls = window.shotControls) },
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
      name: 'hero-torso-front',
      steps: [...closeUp(TORSO_CAMERA), ...face(TOWARDS_CAMERA), ...frameAt(TORSO_HEIGHT)],
      crop: torsoCrop,
      upscale: 2,
    },
    {
      name: 'hero-torso-back',
      steps: [...closeUp(TORSO_CAMERA), ...face(AWAY), ...frameAt(TORSO_HEIGHT)],
      crop: torsoCrop,
      upscale: 2,
    },
    { name: 'hero-arms', steps: [...closeUp(TORSO_CAMERA), ...face([1, 0]), ...frameAt(TORSO_HEIGHT)], crop: torsoCrop, upscale: 2 },
    { name: 'hero-head', steps: [...closeUp(HEAD_CAMERA), ...face(TOWARDS_CAMERA), ...frameAt(HEAD_HEIGHT)], crop: headCrop, upscale: 2 },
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
      name: 'emp-palm-charge',
      steps: [...closeUp({ pitch: 45, closeness: 2.2 }), ...wear('palmBlast', SIDEWAYS), { send: { type: 'palmBlast' } }, { wait: 0.3 }],
    },
    {
      name: 'emp-palm-bolt',
      steps: [...closeUp({ pitch: 45, closeness: 2.2 }), ...wear('palmBlast', SIDEWAYS), { send: { type: 'palmBlast' } }, { wait: 0.55 }],
    },
    {
      name: 'emp-burst',
      steps: [
        ...closeUp({ pitch: 45, closeness: 2.2 }), ...wear('palmBlast', SIDEWAYS),
        ...bring('crawler', 3),
        { send: { type: 'palmBlast' } }, { wait: 0.75 },
      ],
    },
    {
      name: 'emp-stunned',
      steps: [
        ...closeUp({ pitch: 45, closeness: 2.2 }), ...wear('palmBlast', SIDEWAYS),
        ...bring('loader', 1),
        { send: { type: 'palmBlast' } }, { wait: 1.3 },
      ],
    },
    {
      name: 'floor-parts',
      steps: [
        ...closeUp({ pitch: 45, closeness: 2.2 }),
        ...face(AWAY), { send: { type: 'dropPart', part: 'plating' } },
        ...face(SIDEWAYS), { send: { type: 'dropPart', part: 'thrusters' } },
        ...face([-1, 1]), { send: { type: 'dropPart', part: 'plasmaBlade' } },
        ...face([1, 0]), { send: { type: 'dropPart', part: 'palmBlast' } },
        ...face(TOWARDS_CAMERA),
      ],
    },
    { name: 'arena-phone', viewport: { width: 390, height: 844 }, steps: [...face(TOWARDS_CAMERA), { wait: 1 }] },
    { name: 'arena-desktop', viewport: { width: 1440, height: 900 }, steps: [...face(TOWARDS_CAMERA), { wait: 1 }] },
    // U-7 heating as its energy drains: warm at about half, and overheated, venting steam.
    { name: 'hero-warm', steps: [...closeUp(), ...face(TOWARDS_CAMERA), energyAt(0.4), { wait: 0.5 }], crop: closeCrop },
    { name: 'hero-overheated', steps: [...closeUp(), ...face(SIDEWAYS), energyAt(0), { wait: 0.5 }], crop: closeCrop },
    // The HUD with U-7 overheated and its integrity low, as played on a phone and a desktop.
    {
      name: 'hud-hot-phone',
      viewport: { width: 390, height: 844 },
      steps: [...face(TOWARDS_CAMERA), integrityAt(0.2), energyAt(0), { wait: 0.4 }],
    },
    {
      name: 'hud-hot-desktop',
      viewport: { width: 1440, height: 900 },
      steps: [...face(TOWARDS_CAMERA), ...wear('palmBlast', TOWARDS_CAMERA), integrityAt(0.2), energyAt(0), { wait: 0.4 }],
    },
    // A loader knocked down in front of U-7 lying as a wreck, its countdown running and the cyan ring under it while it
    // can be Linked onto, with the Link button; then risen as U-7's ally, cyan.
    // Metal shards breaking off machines as U-7 punches them, a loader still in the fight and a sentry knocked down,
    // its shards falling from where it floats.
    { name: 'debris-hits', steps: [...closeUp({ pitch: 45, closeness: 2.2 }), ...face(SIDEWAYS), ...punched('loader', 3), { wait: 0.3 }] },
    { name: 'debris-death', steps: [...closeUp({ pitch: 45, closeness: 2.2 }), ...face(SIDEWAYS), ...wrecked('sentry').slice(0, -1), { wait: 0.9 }] },
    // Two crawlers and a loader let loose on U-7 from in front of it, coming in and striking, each blow's clip playing.
    {
      name: 'crowd-fight',
      steps: [
        ...closeUp({ pitch: 50, closeness: 1.6 }), ...face(SIDEWAYS), ...bring('loader', 1), ...bring('crawler', 2),
        { send: { type: 'arenaSwitch', name: 'heroDeathless', on: true } },
        { send: { type: 'arenaSwitch', name: 'machinesFight', on: true } },
        { wait: 0.6 },
      ],
    },
    // A sentry knocked down, crashed to the floor as its wreck.
    { name: 'sentry-fallen', steps: [...closeUp({ pitch: 45, closeness: 2.2 }), ...face(SIDEWAYS), ...wrecked('sentry')] },
    { name: 'wreck-countdown', steps: [...face(SIDEWAYS), ...wrecked('loader'), { wait: 2.5 }] },
    { name: 'wreck-phone', viewport: { width: 390, height: 844 }, steps: [touch, ...face(SIDEWAYS), ...wrecked('loader')] },
    {
      name: 'ally-raised',
      steps: [...face(SIDEWAYS), ...wrecked('loader'), { send: { type: 'link' } }, { wait: 2.5 }],
    },
    // The tracker, a hunter, mid wind-up in front of U-7, its blade burning bright, its name over it, its eyes on its
    // lenses: facing the camera, with U-7 facing away, and seen from the side, with U-7 facing across the screen; its
    // slash sweeping its blade past U-7 with the swish it leaves; and called, held where it came in, as played on a
    // desktop.
    { name: 'tracker-windup', steps: [...trackerInFront(AWAY), { wait: 0.3 }] },
    { name: 'tracker-side', steps: [...trackerInFront(SIDEWAYS), { wait: 0.3 }] },
    { name: 'tracker-slash', steps: [...trackerInFront(AWAY), { wait: 0.75 }] },
    // Each cut at the moment it lands, the tracker stood just inside where it steps in to for it, the blade's tip
    // reaching U-7's middle: seen from the side, with U-7 facing across the screen.
    { name: 'tracker-slash-hit', steps: [...trackerInFront(SIDEWAYS, 2.45), { wait: 0.7 }] },
    { name: 'tracker-thrust-hit', steps: [...trackerInFront(SIDEWAYS, 3.15, true), { wait: 0.7 }] },
    // The lancer, a hunter: held still facing the camera and from the side, the thrusters on its back and its eye on its
    // lens; winding up its charge from middle range, the red lane on the floor and its thrusters flaring; mid-charge,
    // running flat out; mid-hop back from U-7 come close; and mid-charge from the side, the thrusters and eye mid-clip.
    { name: 'lancer-front', steps: lancerInFront(AWAY, 2.2, false, LANCER_CAMERA) },
    {
      // Hurt, so its health bar shows with its name.
      name: 'lancer-hurt',
      steps: [
        ...lancerInFront(AWAY, 2.2, false, LANCER_CAMERA),
        {
          run: (game) => {
            const { levels, levelId } = game.state;
            const lancer = levels[levelId].enemies.find((e) => e.kind === 'lancer');
            lancer.hp = lancer.maxHp / 2;
          },
        },
        { wait: 0.1 },
      ],
    },
    { name: 'lancer-phone', viewport: { width: 390, height: 844 }, steps: [touch, ...lancerInFront(AWAY, 2.2, false)] },
    { name: 'lancer-side', steps: lancerInFront(SIDEWAYS, 2.2, false, LANCER_CAMERA) },
    { name: 'lancer-back', steps: lancerInFront(TOWARDS_CAMERA, 2.2, false, LANCER_CAMERA) },
    {
      name: 'lancer-windup', viewport: { width: 1440, height: 900 },
      steps: [...lancerInFront(SIDEWAYS, 4.5, true, { pitch: 45, closeness: 1.5 }), { wait: 0.4 }],
    },
    {
      name: 'lancer-charge', viewport: { width: 1440, height: 900 },
      steps: [...lancerInFront(SIDEWAYS, 5, true, { pitch: 45, closeness: 1.5 }), { wait: 0.8 }],
    },
    {
      name: 'lancer-charge-side', viewport: { width: 1440, height: 900 },
      steps: [...lancerInFront(SIDEWAYS, 3.6, true, LANCER_CAMERA), { wait: 0.75 }],
    },
    {
      name: 'lancer-pullback', viewport: { width: 1440, height: 900 },
      steps: [...lancerInFront(SIDEWAYS, 1.5, true, LANCER_CAMERA), { wait: 0.15 }],
    },
    // Each of its close blows as it lands, the lancer stood just inside where it steps in to for it, the pod or the foot
    // reaching into U-7: seen from the side.
    { name: 'lancer-butt-hit', viewport: { width: 1440, height: 900 }, steps: lancerStrikes(1.2, false) },
    { name: 'lancer-kick-hit', viewport: { width: 1440, height: 900 }, steps: lancerStrikes(1.75, true) },
    {
      name: 'tracker-called',
      viewport: { width: 1440, height: 900 },
      steps: [
        // Called the way U-7 faces, across the screen, the camera drawn back to show them.
        camera({ closeness: 1.5 }), ...face(SIDEWAYS), { send: { type: 'arenaSwitch', name: 'machinesFight', on: false } }, { wait: 0.1 },
        { send: { type: 'callHunter', kind: 'tracker' } }, { wait: 1 },
      ],
    },
    // The tracker leaping at U-7 from where it's called, as played on a desktop: its eyes' red beam scanning U-7,
    // settling on it; crouched with the red mark on the floor
    // round U-7 where it will land, then landing on it; and stalking in with its blade away, its leap held off.
    { name: 'tracker-scan', viewport: { width: 1440, height: 900 }, steps: [...leapingTracker, { wait: 0.35 }] },
    { name: 'tracker-leap-mark', viewport: { width: 1440, height: 900 }, steps: [...leapingTracker, { wait: 0.9 }] },
    { name: 'tracker-leap-land', viewport: { width: 1440, height: 900 }, steps: [...leapingTracker, { wait: 1.7 }] },
    {
      name: 'tracker-stalk',
      viewport: { width: 1440, height: 900 },
      steps: [
        ...calledTracker({ pitch: 40, closeness: 1.8 }),
        { run: (game) => (game.state.levels[game.state.levelId].enemies.find((e) => e.kind === 'tracker').memory.leapCooldown = 60) },
        { send: { type: 'arenaSwitch', name: 'machinesFight', on: true } },
        { wait: 1.6 },
      ],
    },
    {
      name: 'ally-phone',
      viewport: { width: 390, height: 844 },
      steps: [touch, ...face(SIDEWAYS), ...wrecked('loader'), { send: { type: 'link' } }, { wait: 2.5 }],
    },
    // The armoured crawler, the third hunter, held still 5 tiles from U-7, clear of its wide legs: facing the camera,
    // from the side and from behind, its eye on its lens; its turret come round to U-7 behind it while its body faces away; mid-stride,
    // walking at U-7; and beside the tracker and U-7, as played on a desktop, for its size.
    { name: 'crawler-front', steps: crawlerInFront(AWAY, 5) },
    { name: 'crawler-side', steps: crawlerInFront(OTHER_SIDE, 5) },
    { name: 'crawler-back', steps: crawlerInFront(TOWARDS_CAMERA, 5) },
    { name: 'crawler-head-behind', steps: [...crawlerInFront(OTHER_SIDE, 4, { away: true, still: true }), { wait: 1.2 }] },
    { name: 'crawler-walk', steps: [...crawlerInFront(OTHER_SIDE, 7, { fights: true }), { wait: 2 }] },
    {
      name: 'crawler-size',
      viewport: { width: 1440, height: 900 },
      steps: [
        ...crawlerInFront(OTHER_SIDE, 4.5, { still: true, changes: { pitch: 20, closeness: 0.9, screenOffset: 80 } }),
        { send: { type: 'callHunter', kind: 'tracker' } },
        { wait: 1 },
        {
          // Side by side across the screen, the crawler furthest, each facing the camera.
          run: (game) => {
            const { hero, levels, levelId } = game.state;
            const enemies = levels[levelId].enemies;
            const length = Math.hypot(hero.facingX, hero.facingY) || 1;
            const [fx, fy] = [hero.facingX / length, hero.facingY / length];
            const put = (e, along) => {
              e.x = e.prevX = hero.x + fx * along;
              e.y = e.prevY = hero.y + fy * along;
              Object.assign(e, { facingX: Math.SQRT1_2, facingY: Math.SQRT1_2 });
            };
            put(enemies.find((e) => e.kind === 'tracker'), 2);
            // The crawler's feet plant about four tiles out from its middle.
            put(enemies.find((e) => e.kind === 'armouredCrawler'), 8);
            Object.assign(hero, { facingX: Math.SQRT1_2, facingY: Math.SQRT1_2 });
          },
        },
        // Before the tracker, held, comes round to U-7.
        { wait: 0.05 },
      ],
    },
    // A crawler's and the tracker's wrecks once their death clips are over, shorting out from where their bodies lie,
    // the crawler with the Link ring under it. Last, as they make the page's random numbers spark every frame.
    { name: 'wreck-sparks-crawler', steps: [
      {
        // Back where U-7 started, and the crawler's turn speed as it was, after the crawler's shots.
        run: (game) => {
          if (window.crawlerTurnSpeed) game.state.rules.enemies.armouredCrawler.turnSpeed = window.crawlerTurnSpeed;
          if (!window.startHome) return;
          window.shotHome = window.startHome;
          const { x, y } = window.startHome;
          Object.assign(game.state.hero, { x, y, prevX: x, prevY: y, path: null });
        },
      },...closeUp({ pitch: 45, closeness: 2.2 }), ...face(SIDEWAYS), ...wrecked('crawler'), ...shorting] },
    {
      name: 'wreck-sparks-tracker',
      steps: [
        ...closeUp({ pitch: 45, closeness: 1.8 }), ...face(SIDEWAYS),
        { send: { type: 'arenaSwitch', name: 'machinesFight', on: false } },
        { send: { type: 'callHunter', kind: 'tracker' } },
        { wait: 1 },
        {
          run: (game) => {
            const { hero, levels, levelId } = game.state;
            const tracker = levels[levelId].enemies.find((e) => e.kind === 'tracker' && !e.dead);
            const length = Math.hypot(hero.facingX, hero.facingY) || 1;
            tracker.x = tracker.prevX = hero.x + (hero.facingX / length) * 1.6;
            tracker.y = tracker.prevY = hero.y + (hero.facingY / length) * 1.6;
            Object.assign(tracker, { hp: 1, facingX: hero.facingX / length, facingY: hero.facingY / length });
          },
        },
        { send: { type: 'attackNearest' } },
        { wait: 0.6 },
        // U-7 steps back, out of the way of the body as it falls.
        ...face(AWAY),
        ...shorting,
      ],
    },
  ],
};
