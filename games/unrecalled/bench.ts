import type { BenchConfig, BenchFrame, BenchStage } from '../../tools/bench/config';
import { BLADE_HIT, PLASMA_BLADE } from './art/combo-look';
import {
  CHARGE_COLOUR, CORE_COLOUR, CRACK_COLOUR, empCannon, FLOOR_EMP_CANNON, FLOOR_PART, heroArmour, heroGlow, MODEL_URLS, PUNCH_DUST_COLOUR,
  SEISMIC_LOOK, thrusters, unrecalledLook, WORN_MODELS,
} from './art/look';
import { U7_FIGHTING } from './content/hero';
import { PART_NAMES } from './content/parts';
import { unrecalledContent } from './content/world';
import { Lightning } from './effects/lightning';
import { BladeEffects } from './extensions/blade-effects';
import { EMP_MOUNTS } from './extensions/cannon-mount';
import { COMBO_SIGNALS } from './extensions/combo';
import { EMP_DELIVERIES } from './extensions/emp-cannon';
import { GROUND_PUNCHES, SeismicEffects } from './extensions/seismic-effects';
import { PartEffects } from './extensions/part-effects';
import { clearFloorParts, dropPart, type PartId } from './extensions/parts';
import { createGameState } from './rules/setup';
import { currentLevel } from './rules/state';
import { PART_RULES } from './step';

/**
 * Unrecalled's look bench (`tools/bench/`): U-7 with its plating, worn thrusters, blade and EMP cannon, each machine,
 * the thrusters and the EMP cannon as their models, and each part lying on the floor, in the arena as the game lights it, dressed and drawn by the
 * game's own look code. The game's state is only there for that code to read: U-7's id, and the parts on the floor.
 */
const state = createGameState(unrecalledContent(), 1);
const HERO_ID = String(state.hero.id);
/** How long the fist takes to strike the floor, as U-7's rules have it. */
const SEISMIC_WIND_UP = U7_FIGHTING.emp.seismic.windUp;

/** The subjects showing a part lying on the floor, by the part. */
const ON_THE_FLOOR: Record<string, PartId> = {
  'Floor: plasma blade': 'plasmaBlade',
  'Floor: thrusters': 'thrusters',
  'Floor: plating': 'plating',
  'Floor: EMP cannon': 'empCannon',
};

/** The parts U-7 wears by the bench's toggles: each toggle's id, and the part's name in U-7's look. */
const WORN_BY_TOGGLE: Array<[string, string]> = [['thrusters', WORN_MODELS.thrusters!], ['cannon', WORN_MODELS.empCannon!]];

/** Whether the bench's EMP delivery is the seismic strike, which shows no cannon. */
const seismicOn = (toggles: Readonly<Record<string, number>>): boolean => EMP_DELIVERIES[toggles.delivery!] === 'seismic';

/**
 * What the game draws round its subjects each frame: U-7's plating easing on and wearing, its core's glow and the light
 * it carries, its thrusters turning (burning as it dashes), its blade out, its EMP cannon on the mount picked, held as
 * far up as the pose slider says or swinging through its firing motion as Fire is pressed, or, with the EMP delivered
 * by a seismic strike, no cannon and U-7 driving its fist into the floor as Fire is pressed, with the ground punch
 * picked; and a part lying on the floor.
 */
function start(stage: BenchStage): (frame: BenchFrame) => void {
  const { renderer } = stage;
  const world = { renderer, state, labels: stage.labels, project: stage.project };
  const parts = new PartEffects(world, FLOOR_PART, PLASMA_BLADE, PART_NAMES, PART_RULES);
  // Nothing is cut on the bench, so a blade blow's lightning and flashes are never asked for.
  const view = { lightning: new Lightning(renderer), flash: () => {} };
  const blade = new BladeEffects({ ...world, play: { view } }, PLASMA_BLADE, BLADE_HIT, CORE_COLOUR, CHARGE_COLOUR);
  const glow = renderer.glow.bind(renderer);
  let bladeOut = false;
  let lying: PartId | null = null;
  let landed = 0;
  let fired: number | null = null;
  empCannon.playClip = (clip, seconds) => renderer.playActor(HERO_ID, 'attack', seconds, { clip });
  const seismic = new SeismicEffects(world, view.lightning.strike.bind(view.lightning), SEISMIC_LOOK, {
    glow: CORE_COLOUR, charge: CHARGE_COLOUR, cracks: CRACK_COLOUR, dust: PUNCH_DUST_COLOUR,
  });

  return ({ subject, toggles, x, y, frameSeconds, wallSeconds }) => {
    const isHero = subject.actor === 'hero';
    heroArmour.draw(toggles.plating === 1, 1 - toggles.wear!, wallSeconds);
    // U-7's light is its core's; nothing else carries one.
    const core = heroGlow.draw(false, wallSeconds);
    renderer.dimViewerLight(isHero ? core : 0);
    thrusters.draw(isHero && toggles.dashing === 1, frameSeconds, glow);

    const out = isHero && toggles.blade === 1;
    if (out !== bladeOut) {
      bladeOut = out;
      const name = out ? COMBO_SIGNALS.bladeOut : COMBO_SIGNALS.bladeIn;
      blade.react([{ type: 'Signal', name, x, y, actorId: state.hero.id }]);
    }
    blade.draw(wallSeconds);

    empCannon.mount = EMP_MOUNTS[toggles.mount!] ?? EMP_MOUNTS[0];
    SEISMIC_LOOK.punch = GROUND_PUNCHES[toggles.punch!] ?? GROUND_PUNCHES[0];
    if (fired !== null && toggles.fire !== fired) {
      if (seismicOn(toggles)) seismic.strike(SEISMIC_WIND_UP);
      else empCannon.fire();
    }
    fired = toggles.fire!;
    empCannon.draw(wallSeconds, toggles.cannonPose);
    seismic.draw(1, frameSeconds);

    const part = ON_THE_FLOOR[subject.name] ?? null;
    if (part !== lying) {
      lying = part;
      clearFloorParts(state);
      if (part) landed = dropPart(state, part, x, y, x, y, []).droppedAt + PART_RULES.settleSeconds;
    }
    // Landed, and never fading away.
    state.time = landed;
    parts.draw(frameSeconds);
  };
}

const bench: BenchConfig = {
  look: unrecalledLook,
  models: MODEL_URLS,
  level: () => currentLevel(state).level,
  subjects: [
    {
      name: 'U-7', actor: 'hero', actorId: HERO_ID,
      wearing: (toggles) => WORN_BY_TOGGLE.filter(([id]) => toggles[id] === 1 && !(id === 'cannon' && seismicOn(toggles))).map(([, worn]) => worn),
    },
    { name: 'Crawler', actor: 'crawler' },
    { name: 'Loader', actor: 'loader' },
    { name: 'Sentry', actor: 'sentry' },
    { name: 'Thrusters', actor: FLOOR_PART.models.thrusters! },
    { name: 'EMP cannon', actor: FLOOR_EMP_CANNON },
    { name: 'Floor: plasma blade', height: 1.1 },
    { name: 'Floor: thrusters', height: 0.8 },
    { name: 'Floor: plating', height: 0.9 },
    { name: 'Floor: EMP cannon', height: 0.8 },
  ],
  toggles: [
    { id: 'plating', label: 'Plating', kind: 'switch', initial: 0 },
    { id: 'wear', label: 'Wear', kind: 'slider', initial: 0, min: 0, max: 1, step: 0.01 },
    { id: 'thrusters', label: 'Thrusters worn', kind: 'switch', initial: 0 },
    { id: 'dashing', label: 'Thrusters burning', kind: 'switch', initial: 0 },
    { id: 'blade', label: 'Blade out', kind: 'switch', initial: 0 },
    { id: 'cannon', label: 'EMP cannon worn', kind: 'switch', initial: 0 },
    { id: 'mount', label: 'Cannon mount', kind: 'choice', options: EMP_MOUNTS, initial: 0 },
    { id: 'cannonPose', label: 'Cannon pose', kind: 'slider', initial: 0, min: 0, max: 1, step: 0.01 },
    { id: 'delivery', label: 'EMP delivery', kind: 'choice', options: EMP_DELIVERIES, initial: 0 },
    { id: 'punch', label: 'Ground punch', kind: 'choice', options: GROUND_PUNCHES, initial: 0 },
    { id: 'fire', label: 'Fire', kind: 'button' },
  ],
  start,
};

export default bench;
