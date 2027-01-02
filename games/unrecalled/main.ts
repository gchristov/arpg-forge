import '@fontsource/alegreya-sans/500.css';
import { healthBarHeight } from './play/health-bar';
import '@fontsource/alegreya-sans/700.css';
import '@fontsource/exo-2/600.css';
import '@fontsource/exo-2/700.css';
import '@fontsource/exo-2/800.css';
import { Synth } from '../../engine/audio/synth';
import { Game } from '../../engine/game/game';
import { PX } from './art/pixel';
import { currentLevel, type RefusalReason, type SimEvent } from './rules/state';
import { AIM_LOOK, CHARGE_COLOUR, CORE_COLOUR, CRAWLER_TURRET, CROWD_RETURN_LOOK, CRACK_COLOUR, EMP_LOOK, HEAT_COLOURS, FLOOR_PART, heroGlow, heroHeatGlow, VAPOUR_LOOK, LINK_CLIPS, LINK_LOOK, MACHINE_CORES, MODEL_URLS, PUNCH_CHARGE, PUNCH_DUST_COLOUR, PALM_LOOK, WRECK_LOOK, MACHINE_DEBRIS, ALLY_LOOK, PLATING_ARMOUR, PLATING_EFFECTS, heroArmour, PUNCH_IMPACT, THRUSTER_LOOK, thrusters, unrecalledLook } from './art/look';
import { BLADE_HIT, HIT_CLIPS, HIT_LOOKS, PLASMA_BLADE, SLAM } from './art/combo-look';
import { LANCER_CHARGE_DUST, LANCER_CHARGE_LANE, HEAVY_STEPS, HUNTER_LOOKS, LANDING_FLASH_COLOUR, TRACKER_LEAP } from './art/hunter-look';
import { ChargeEffects } from './extensions/charge-effects';
import { HUNTER_NAMES } from './content/enemies';
import { unrecalledSounds } from './audio/sounds';
import { PART_GAINS, PART_NAMES, PLATING_RESTORED } from './content/parts';
import { unrecalledContent } from './content/world';
import { LINK_SIGNALS } from './extensions/link';
import { PART_SIGNALS, type PartId } from './extensions/parts';
import { PartEffects } from './extensions/part-effects';
import { PlatingEffects } from './extensions/plating-effects';
import { PLATING_SIGNALS } from './extensions/plating';
import { BladeEffects } from './extensions/blade-effects';
import { HunterEffects } from './extensions/hunter-effects';
import { burnsThrusters } from './extensions/skirmish';
import { HeavySteps } from './extensions/heavy-steps';
import { LeapEffects } from './extensions/leap-effects';
import { EmpEffects } from './extensions/emp-effects';
import { HeatEffects } from './extensions/heat-effects';
import { PalmEffects } from './extensions/palm-effects';
import { DASH_MOVE, DASH_SIGNAL } from './extensions/dash';
import { ENERGY_SIGNALS } from './extensions/energy';
import { PART_RULES } from './step';
import { windingFist } from './extensions/punch-wind-up';
import { LinkEffects } from './extensions/link-effects';
import { CrowdEffects } from './extensions/crowd-effects';
import { WreckEffects } from './extensions/wreck-effects';
import { DebrisEffects } from './extensions/debris-effects';
import { FallEffects } from './extensions/fall-effects';
import { AllyEffects } from './extensions/ally-effects';
import { ALLY_SIGNALS } from './extensions/allies';
import { WRECK_SIGNALS } from './extensions/wrecks';
import { SwingEffects } from './extensions/swing-effects';
import { SWING_SIGNALS } from './extensions/basic-attack';
import { SlamEffects } from './extensions/slam-effects';
import { COMBO_SIGNALS, landsAsCut } from './extensions/combo';
import { Hud } from './ui/hud';
import { UnrecalledPlay } from './play/unrecalled-play';
import { FeelKnobs, feelTunables } from './play/tuning';
import { ToolsPanel } from './play/tools-panel';
import { CameraTools } from './play/camera-tools';
import { PAD_RUMBLE, PadRumble } from './play/pad-rumble';
import { padStartsPlay, STICK } from './play/controls';
import { SkillAim } from './play/skill-aim';
import { AimMarker } from './effects/aim-marker';
import { canPalmBlast, palmBlastSettings } from './extensions/palm-blast';
import type { Vec2 } from '../../engine/core/math';
import { PAD_BUTTON } from '../../engine/input/gamepad';
import { TuningPanel } from '../../engine/ui/tuning-panel';
import type { CameraLook } from '../../engine/render/look';

const game = new Game<UnrecalledPlay>({
  canvas: document.querySelector<HTMLCanvasElement>('#game')!,
  saveKey: 'unrecalled',
  look: unrecalledLook,
  models: MODEL_URLS,
  floatingText: { seconds: 1.1, rise: 0.75, fade: { from: 1.4, perSecond: 1.3 } },
  play: (stage) => new UnrecalledPlay(stage, unrecalledContent()),
});
const { state, labels, platform } = game;
const { view, controls } = game.play;
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const hud = new Hud(
  (command) => game.send(command),
  (held) => {
    controls.attackHeld = held;
    if (held) game.send({ type: 'attackNearest' });
  },
  PART_RULES.plating,
  HEAT_COLOURS,
  game.project,
);

// The EMP is aimed as a skill is in Diablo Immortal: a tap on its button casts at the nearest machine, and a drag from it
// aims where it bursts, shown on the ground while aiming (and followed as U-7 moves), casting there on letting go.
const aimMarker = new AimMarker(game.renderer, AIM_LOOK);
/** How far a drag aims the EMP at most, in tiles: as far as it flies with nothing to aim at, so it lands on screen. */
const empAimReach = (): number => {
  const settings = palmBlastSettings(state);
  return settings ? Math.min(settings.range, settings.ahead) : 0;
};
const aimed: Vec2 = { x: 0, y: 0 };
const empAimAt = (push: Vec2 | null): Vec2 | null => {
  return push ? game.play.aimPoint(push, empAimReach(), aimed) : null;
};
const showEmpAim = (push: Vec2 | null): void => {
  const settings = palmBlastSettings(state);
  const at = canPalmBlast(state) ? empAimAt(push) : null;
  if (at && settings) aimMarker.show(state.hero.x, state.hero.y, empAimReach(), at.x, at.y, settings.radius);
  else aimMarker.hide();
};
const empAim = new SkillAim($('bEmp'), { radius: () => STICK.radius * 2, slop: STICK.tapSlop }, {
  aim: showEmpAim,
  cast: (push) => {
    aimMarker.hide();
    const at = empAimAt(push);
    game.send(at ? { type: 'palmBlast', at: { x: at.x, y: at.y } } : { type: 'palmBlast' });
  },
  cancel: () => aimMarker.hide(),
});

// The HUD, the stick and the buttons follow the kind of input used last (`theme.css`).
controls.onScheme((scheme) => (document.body.dataset.controls = scheme));

// With `?debug`, a Tools panel sets the arena up and tunes how fighting feels and the camera while it's played, a few
// big knobs and presets with the details folded away; nothing on it is kept, so every load starts from the game's
// defaults.
const tools = new URLSearchParams(location.search).has('debug') ? debugTools() : null;

function debugTools(): ToolsPanel {
  const details = feelTunables(state, PUNCH_IMPACT, PUNCH_CHARGE, LINK_LOOK, { hits: HIT_LOOKS, slam: SLAM }, {
    floor: FLOOR_PART, thrusters: THRUSTER_LOOK, coat: PLATING_ARMOUR,
  }, CRAWLER_TURRET);
  const knobs = new FeelKnobs(details);
  const camera = new CameraTools(game.renderer);
  // The HUD's looks to compare (`theme.css`, by `body[data-hud]`): Kit, drawn to match the game's art packs, as the page
  // starts, and Hologram.
  const hudStyles = { names: ['Kit', 'Hologram'], show: (name: string) => (document.body.dataset.hud = name.toLowerCase()) };
  const panel = new ToolsPanel(state, (command) => game.send(command), knobs, camera, (on) => game.showDebugOverlay(on), hudStyles);
  const holder = document.createElement('div');
  holder.className = 'tuning-panels';
  document.body.append(holder);
  new TuningPanel(holder, 'Tools', panel.tunables(), {
    className: 'tuning',
    actions: panel.actions(),
    details: { label: 'Details', tunables: details },
    footer: panel.footer(),
    copy: () => panel.json(),
  });
  // For `tools/browser/shots.sh`: reads and frames the camera as a look round needs, closer than the sliders go, and
  // tells where on screen a point `height` tiles above U-7's feet is, to crop round it.
  Object.assign((window as unknown as { game: object }).game, {
    camera: (): CameraLook => structuredClone(game.renderer.cameraSettings),
    setCamera: (changes: Partial<CameraLook>) => game.renderer.setCamera(changes),
    heroOnScreen: (height = 0) => game.project(state.hero.x, state.hero.y, height, { x: 0, y: 0 }),
  });
  return panel;
}

const synth = new Synth();
// Sound is off while it waits for its own pass: nothing plays, and the sound button is hidden.
const SOUND_OFFERED = false;
synth.muted = !SOUND_OFFERED || platform.load('muted') !== 'false';
const sfx = unrecalledSounds(synth);
/** Cuts short the sound of U-7's fist charging, for a charge that fizzles out. */
let stopWindUp = (): void => {};
const showMuted = (): void => {
  $('mute').classList.toggle('off', synth.muted);
  $('mute').setAttribute('aria-pressed', String(!synth.muted));
};
showMuted();
$('mute').hidden = !SOUND_OFFERED;
$('mute').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  synth.unlock();
  synth.muted = !synth.muted;
  platform.save('muted', String(synth.muted));
  showMuted();
});
// Browsers only let sound start from a tap or click.
document.addEventListener('pointerdown', () => synth.unlock(), { capture: true });

$('title').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  void game.start();
});
// The pad rumbles with every shake of the view while it's the input in use; its Create or View button turns that off
// and on, kept for next time.
const padRumble = new PadRumble(PAD_RUMBLE, () => (controls.scheme === 'pad' ? controls.pad.pad : null));
padRumble.on = platform.load('rumble') !== 'false';
game.renderer.onShake((amount) => padRumble.shake(amount, performance.now() / 1000));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) padRumble.stop();
});

/** The pad's buttons that aren't commands: starting from the title, and turning rumble off and on. */
function padButtons(): void {
  const { pad } = controls;
  if (!$('title').hidden && padStartsPlay(pad)) void game.start();
  if (pad.pressed(PAD_BUTTON.select)) {
    padRumble.on = !padRumble.on;
    if (!padRumble.on) padRumble.stop();
    platform.save('rumble', String(padRumble.on));
    hud.banner(padRumble.on ? 'Rumble on' : 'Rumble off', '', 1.2);
  }
}

const goLabel = document.querySelector<HTMLElement>('#title .go')!;
const ready = goLabel.textContent;
goLabel.textContent = 'Loading…';
void game.modelsLoaded.then(() => {
  goLabel.textContent = ready;
  $('title').classList.remove('loading');
});

const REFUSALS: Record<RefusalReason, string> = {
  noHealingItems: 'No patch kits',
  fullHealth: 'Already patched up',
};

const kindOf = (enemyId: number | undefined): string | undefined => {
  const ls = currentLevel(state);
  return (ls.enemies.find((e) => e.id === enemyId) ?? ls.allies.find((a) => a.id === enemyId))?.kind;
};
const swingEffects = new SwingEffects(game, CORE_COLOUR, PUNCH_IMPACT, HIT_LOOKS, HIT_CLIPS, {
  look: PUNCH_CHARGE,
  colour: CHARGE_COLOUR,
  fizzled: () => {
    stopWindUp();
    sfx.fizzle();
  },
}, PUNCH_DUST_COLOUR);
const slamEffects = new SlamEffects(game, SLAM, PUNCH_IMPACT, HIT_LOOKS.slam, {
  dome: CORE_COLOUR, bolts: CHARGE_COLOUR, dust: PUNCH_DUST_COLOUR, cracks: CRACK_COLOUR, crackGlow: CORE_COLOUR,
});
const bladeEffects = new BladeEffects(game, PLASMA_BLADE, BLADE_HIT, CORE_COLOUR, CHARGE_COLOUR);
const strike = view.lightning.strike.bind(view.lightning);
const partEffects = new PartEffects(game, FLOOR_PART, PLASMA_BLADE, PART_NAMES, PART_RULES, strike);
const hunterEffects = new HunterEffects(
  game, HUNTER_LOOKS, { blade: CORE_COLOUR, light: CHARGE_COLOUR }, HUNTER_NAMES,
  (kind) => healthBarHeight(unrecalledLook.actor(kind)),
);
const platingEffects = new PlatingEffects(game, PLATING_EFFECTS, heroArmour, PART_RULES.plating);
const linkEffects = new LinkEffects(game, CORE_COLOUR, MACHINE_CORES, LINK_LOOK, LINK_CLIPS);
const crowdEffects = new CrowdEffects(view, CROWD_RETURN_LOOK);
const wreckEffects = new WreckEffects(game, WRECK_LOOK);
const debrisEffects = new DebrisEffects(game, MACHINE_DEBRIS, (kind) => unrecalledLook.actor(kind));
const fallEffects = new FallEffects(game, unrecalledLook.play.fall, (kind) => unrecalledLook.actor(kind), debrisEffects.shed.bind(debrisEffects));
const allyEffects = new AllyEffects(game, ALLY_LOOK);
const leapEffects = new LeapEffects(game, TRACKER_LEAP, {
  dust: PUNCH_DUST_COLOUR, flash: LANDING_FLASH_COLOUR, cracks: CRACK_COLOUR, crackGlow: LANDING_FLASH_COLOUR,
}, debrisEffects.shed.bind(debrisEffects));
const heavySteps = new HeavySteps(
  game, HEAVY_STEPS, PUNCH_DUST_COLOUR, (e) => e.moving || game.play.view.turnSteps.wasTurning(e.id),
);
const chargeEffects = new ChargeEffects(game, LANCER_CHARGE_LANE, LANCER_CHARGE_DUST, PUNCH_DUST_COLOUR);
const empEffects = new EmpEffects(game, EMP_LOOK);
const palmEffects = new PalmEffects(game, strike, PALM_LOOK, {
  hit: HIT_LOOKS.punch, look: PUNCH_CHARGE, colour: CHARGE_COLOUR,
});
const heatEffects = new HeatEffects(game, heroHeatGlow, VAPOUR_LOOK);
const glowOnFloor = game.renderer.glow.bind(game.renderer);
/** Whether the thrusters on the actor `wearer` burn: U-7's as it dashes, a machine's as it charges or hops back. */
const thrustersBurning = (wearer: string): boolean => {
  if (wearer === String(state.hero.id)) return state.hero.move?.name === DASH_MOVE;
  const machine = currentLevel(state).enemies.find((e) => String(e.id) === wearer);
  return machine !== undefined && burnsThrusters(machine);
};

/** Unrecalled's sounds for the rules' events. */
function playSounds(events: SimEvent[]): void {
  // A blow of U-7's fists or blade has its own sound, once however many machines it lands on, in place of their clanks.
  const landed = (cuts: boolean) =>
    events.some((e) => e.type === 'Signal' && e.name === SWING_SIGNALS.landed && landsAsCut(e) === cuts);
  const punched = landed(false);
  const cut = landed(true);
  const slammed = events.some((e) => e.type === 'Signal' && e.name === COMBO_SIGNALS.slammed);
  if (punched || slammed) sfx.punch();
  if (cut) sfx.zapSlice();
  if (slammed) sfx.slam();
  for (const e of events) {
    switch (e.type) {
      case 'EnemyDamaged':
        if (!punched && !cut) sfx.clank();
        break;
      case 'HeroHurt':
        sfx.hurt();
        break;
      case 'PickedUp':
        if (e.kind === 'gold') sfx.scrap();
        else sfx.patch();
        break;
      case 'Healed':
        sfx.patch();
        break;
      case 'LevelUp':
        sfx.level();
        break;
      case 'HeroDied':
        sfx.powerDown();
        break;
      case 'ShotFired':
        sfx.pew();
        break;
      case 'Signal':
        if (e.name === LINK_SIGNALS.finished) sfx.slam();
        if (e.name === LINK_SIGNALS.handIn) sfx.crackle();
        if (e.name === PART_SIGNALS.worn || e.name === PLATING_SIGNALS.restored) sfx.cache();
        if (e.name === PLATING_SIGNALS.hit) sfx.clank();
        if (e.name === PLATING_SIGNALS.broken) sfx.crackle();
        if (e.name === DASH_SIGNAL) sfx.zap();
        if (e.name === WRECK_SIGNALS.salvaged) sfx.crackle();
        if (e.name === ALLY_SIGNALS.raised) sfx.cache();
        if (e.name === SWING_SIGNALS.missed) {
          if (landsAsCut(e)) sfx.swish();
          else sfx.whoosh();
        }
        if (e.name === COMBO_SIGNALS.bladeOut) sfx.shing();
        if (e.name === COMBO_SIGNALS.bladeIn) sfx.bladeFold();
        if (windingFist(e, state.hero.id)) {
          stopWindUp = sfx.windUp(e.seconds!);
        }
        break;
      case 'EnemyAlerted':
        sfx.beep();
        break;
      case 'ContainerOpened':
        sfx.cache();
        break;
      case 'Refused':
        if (e.reason !== 'fullHealth') sfx.deny();
        break;
    }
  }
}

/** Unrecalled's words and banners for the rules' events; the engine shows the rest in the world. */
function react(events: SimEvent[]): void {
  playSounds(events);
  linkEffects.react(events);
  swingEffects.react(events);
  slamEffects.react(events);
  bladeEffects.react(events);
  partEffects.react(events);
  platingEffects.react(events);
  empEffects.react(events);
  palmEffects.react(events);
  crowdEffects.react(events);
  wreckEffects.react(events);
  debrisEffects.react(events);
  allyEffects.react(events);
  leapEffects.react(events);
  for (const e of events) {
    switch (e.type) {
      case 'EnemyDamaged': {
        const kind = kindOf(e.enemyId);
        // A hit that deals nothing shows no number.
        if (e.amount === 0) break;
        labels.text(e.x, e.y, 40 * PX * (kind ? view.scaleOf(kind) : 1), String(e.amount), e.crit ? '#ffd070' : '#dfe7ee', e.crit ? 20 : 15);
        break;
      }
      case 'Signal':
        if (e.name === WRECK_SIGNALS.salvaged && (e.amount ?? 0) > 0) {
          labels.text(e.x, e.y, 30 * PX, `+${Math.round(e.amount!)} energy`, '#8ae8ff', 13);
        }
        if (e.name === PART_SIGNALS.worn) {
          const part = e.kind as PartId;
          hud.banner(PART_NAMES[part], PART_GAINS[part]);
        }
        if (e.name === PLATING_SIGNALS.restored) hud.banner(PLATING_RESTORED);
        if (e.name === ENERGY_SIGNALS.short) hud.refused(e.kind!);
        break;
      case 'HeroHurt':
        labels.text(e.x, e.y, 46 * PX, `-${e.amount}`, '#ff7a5a', 15);
        break;
      case 'Healed':
        labels.text(e.x, e.y, 46 * PX, `+${e.amount}`, '#7ae08a', 16);
        break;
      case 'Refused':
        labels.text(e.x, e.y, 50 * PX, REFUSALS[e.reason], '#8a98a6', 13);
        break;
      case 'LevelUp':
        labels.text(state.hero.x, state.hero.y, 70 * PX, `Level ${e.level}`, '#e8c870', 18);
        break;
      case 'PickedUp':
        if (e.kind === 'gold') labels.text(e.x, e.y, 30 * PX, `+${e.amount} scrap`, '#e8c870', 13);
        else labels.text(e.x, e.y, 30 * PX, '+1 patch kit', '#7ae08a', 13);
        break;
      case 'HeroDied':
        hud.hideBanner();
        break;
      case 'HeroRespawned':
        if (e.goldLost) labels.text(state.hero.x, state.hero.y, 70 * PX, `-${e.goldLost} scrap`, '#e8c870', 15);
        break;
    }
  }
}

game.run({
  react,
  update: (s) => {
    padButtons();
    hud.update(s);
  },
  draw: (alpha, frameSeconds) => {
    if (empAim.aiming) showEmpAim(empAim.aimedPush);
    swingEffects.draw(frameSeconds);
    slamEffects.draw(frameSeconds);
    bladeEffects.draw(frameSeconds);
    // The parts' names and the hunters' are the world's tags this frame.
    labels.beginTags();
    partEffects.draw(frameSeconds);
    hunterEffects.draw(alpha, frameSeconds);
    labels.endTags();
    platingEffects.draw(frameSeconds);
    linkEffects.draw(frameSeconds);
    allyEffects.draw(frameSeconds);
    wreckEffects.draw(frameSeconds);
    fallEffects.draw();
    leapEffects.draw(frameSeconds);
    chargeEffects.draw(frameSeconds);
    heavySteps.draw();
    empEffects.draw(frameSeconds);
    palmEffects.draw(alpha, frameSeconds);
    thrusters.draw(thrustersBurning, frameSeconds, glowOnFloor);
    // U-7's light is its core's, so it goes out with the core when U-7 falls, and warms as the core heats.
    const lit = heroGlow.draw(state.hero.dead, frameSeconds);
    game.renderer.dimViewerLight(lit * heatEffects.draw(lit, frameSeconds));
  },
  onStart() {
    synth.unlock();
    $('title').hidden = true;
    tools?.start();
    const { level } = currentLevel(state);
    hud.banner(level.name, level.subtitle, 3);
  },
});
