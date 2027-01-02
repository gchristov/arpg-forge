import type { BenchConfig, BenchFrame, BenchStage } from '../../tools/bench/config';
import { BLADE_HIT, HIT_LOOKS, PLASMA_BLADE } from './art/combo-look';
import {
  CHARGE_COLOUR, CORE_COLOUR, FLOOR_PART, heroArmour, heroGlow, MODEL_URLS, PALM_LOOK, PUNCH_CHARGE, thrusters, unrecalledLook,
  WORN_MODELS,
} from './art/look';
import { U7_FIGHTING } from './content/hero';
import { PART_NAMES } from './content/parts';
import { unrecalledContent } from './content/world';
import { Lightning } from './effects/lightning';
import { BladeEffects } from './extensions/blade-effects';
import { COMBO_SIGNALS } from './extensions/combo';
import { PalmEffects } from './extensions/palm-effects';
import { PartEffects } from './extensions/part-effects';
import { clearFloorParts, dropPart, type PartId } from './extensions/parts';
import { createGameState } from './rules/setup';
import { currentLevel } from './rules/state';
import { PART_RULES } from './step';

/**
 * Unrecalled's look bench (`tools/bench/`): U-7 with its plating, worn thrusters and blade, casting the palm blast, each
 * machine, the armoured crawler's turret turned and spun and its gun spinning, the thrusters as their model, and each part lying on the floor, in the arena as the game lights it, dressed
 * and drawn by the game's own look code. The game's state is only there for that code to read: U-7's id, and the parts
 * on the floor.
 */
const state = createGameState(unrecalledContent(), 1);
const HERO_ID = String(state.hero.id);
/** How long the palm blast's bolt takes to leave the hand, as U-7's rules have it. */
const PALM_WIND_UP = U7_FIGHTING.palmBlast.windUp;

/** The subjects showing a part lying on the floor, by the part. */
const ON_THE_FLOOR: Record<string, PartId> = {
  'Floor: plasma blade': 'plasmaBlade',
  'Floor: thrusters': 'thrusters',
  'Floor: plating': 'plating',
  'Floor: EMP': 'palmBlast',
};

/** U-7's thrusters, by their name in its look. */
const WORN_THRUSTERS = [WORN_MODELS.thrusters!];

/**
 * The armoured crawler's turret and its gun's barrels, each turned so far, in radians: the turret set by its slider
 * and spinning on from there while Head spinning is on, at a turret's pace, and the barrels whirling while Gun spinning
 * is on.
 */
const crawlerTurns = { Turret: 0, Barrels: 0 };
const HEAD_SPIN = (120 * Math.PI) / 180;
const BARREL_SPIN = 3 * 2 * Math.PI;
let headSpun = 0;

/**
 * What the game draws round its subjects each frame: U-7's plating easing on and wearing, its core's glow and the light
 * it carries, its thrusters turning (burning as it dashes), its blade out, U-7 casting the palm blast as Fire is pressed
 * while it wears it, and a part lying on the floor.
 */
function start(stage: BenchStage): (frame: BenchFrame) => void {
  const { renderer } = stage;
  const world = { renderer, state, labels: stage.labels, project: stage.project };
  // Nothing is cut on the bench, so a blade blow's flashes are never asked for; its lightning is the palm blast's and
  // the floor's too.
  const view = { lightning: new Lightning(renderer), flash: () => {} };
  renderer.animate({ update: (_, frameSeconds) => view.lightning.update(frameSeconds) });
  const strike = view.lightning.strike.bind(view.lightning);
  const parts = new PartEffects(world, FLOOR_PART, PLASMA_BLADE, PART_NAMES, PART_RULES, strike);
  const blade = new BladeEffects({ ...world, play: { view } }, PLASMA_BLADE, BLADE_HIT, CORE_COLOUR, CHARGE_COLOUR);
  const glow = renderer.glow.bind(renderer);
  let bladeOut = false;
  let lying: PartId | null = null;
  let landed = 0;
  let fired = 0;
  const palm = new PalmEffects(world, strike, PALM_LOOK, {
    hit: HIT_LOOKS.punch, look: PUNCH_CHARGE, colour: CHARGE_COLOUR,
  });

  return ({ subject, toggles, x, y, frameSeconds, wallSeconds }) => {
    const isHero = subject.actor === 'hero';
    heroArmour.draw(toggles.plating === 1, 1 - toggles.wear!, wallSeconds);
    // U-7's light is its core's; nothing else carries one.
    const core = heroGlow.draw(false, wallSeconds);
    renderer.dimViewerLight(isHero ? core : 0);
    // Only one subject shows at a time: whoever wears the thrusters burns them.
    thrusters.draw(() => toggles.dashing === 1, frameSeconds, glow);

    const out = isHero && toggles.blade === 1;
    if (out !== bladeOut) {
      bladeOut = out;
      const name = out ? COMBO_SIGNALS.bladeOut : COMBO_SIGNALS.bladeIn;
      blade.react([{ type: 'Signal', name, x, y, actorId: state.hero.id }]);
    }
    blade.draw(wallSeconds);

    if (toggles.fire !== fired && isHero && toggles.palmBlast === 1) palm.cast(PALM_WIND_UP);
    fired = toggles.fire!;
    palm.draw(1, frameSeconds);

    if (toggles.headSpin === 1) headSpun += wallSeconds * HEAD_SPIN;
    crawlerTurns.Turret = (toggles.headTurn! * Math.PI) / 180 + headSpun;
    if (toggles.gunSpin === 1) crawlerTurns.Barrels += wallSeconds * BARREL_SPIN;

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
    { name: 'U-7', actor: 'hero', actorId: HERO_ID, wearing: (toggles) => (toggles.thrusters === 1 ? WORN_THRUSTERS : []) },
    { name: 'Crawler', actor: 'crawler' },
    { name: 'Loader', actor: 'loader' },
    { name: 'Sentry', actor: 'sentry' },
    { name: 'Lancer', actor: 'lancer', wearing: () => WORN_THRUSTERS },
    { name: 'Armoured Crawler', actor: 'armouredCrawler', turns: () => crawlerTurns },
    { name: 'Mech: George', actor: 'mech-george' },
    { name: 'Mech: Leela', actor: 'mech-leela' },
    { name: 'Mech: Mike', actor: 'mech-mike' },
    { name: 'Mech: Stan', actor: 'mech-stan' },
    { name: 'Thrusters', actor: FLOOR_PART.models.thrusters! },
    { name: 'Floor: plasma blade', height: 1.1 },
    { name: 'Floor: thrusters', height: 0.8 },
    { name: 'Floor: plating', height: 0.9 },
    { name: 'Floor: EMP', height: 0.8 },
  ],
  toggles: [
    { id: 'plating', label: 'Plating', kind: 'switch', initial: 0 },
    { id: 'wear', label: 'Wear', kind: 'slider', initial: 0, min: 0, max: 1, step: 0.01 },
    { id: 'thrusters', label: 'Thrusters worn', kind: 'switch', initial: 0 },
    { id: 'dashing', label: 'Thrusters burning', kind: 'switch', initial: 0 },
    { id: 'blade', label: 'Blade out', kind: 'switch', initial: 0 },
    { id: 'palmBlast', label: 'EMP', kind: 'switch', initial: 0 },
    { id: 'fire', label: 'Fire', kind: 'button' },
    { id: 'headTurn', label: 'Head turn', kind: 'slider', initial: 0, min: -180, max: 180, step: 1 },
    { id: 'headSpin', label: 'Head spinning', kind: 'switch', initial: 0 },
    { id: 'gunSpin', label: 'Gun spinning', kind: 'switch', initial: 0 },
  ],
  start,
};

export default bench;
