import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import { Synth } from '../../engine/audio/synth';
import { Game } from '../../engine/game/game';
import { PX } from './art/pixel';
import { currentLevel, type RefusalReason, type SimEvent } from './rules/state';
import { BROKEN_SPARK_COLOUR, CARRIER_LOOK, CHARGE_COLOUR, CORE_COLOUR, heroGlow, LINK_CLIPS, LINK_LOOK, MODEL_URLS, PUNCH_CHARGE, PUNCH_DUST_COLOUR, PUNCH_IMPACT, unrecalledLook } from './art/look';
import { BLADE_HIT, HIT_CLIPS, HOOK_IMPACT, PLASMA_BLADE, SLAM, SLAM_IMPACT } from './art/combo-look';
import { unrecalledSounds } from './audio/sounds';
import { PART_NAMES } from './content/hero';
import { unrecalledContent } from './content/world';
import { LINK_SIGNALS } from './extensions/link';
import { PART_SIGNALS, partOf } from './extensions/carriers';
import { SALVAGE_SIGNALS } from './extensions/salvage';
import { windingFist } from './extensions/punch-wind-up';
import { LinkEffects } from './extensions/link-effects';
import { CarrierMarks } from './extensions/carrier-marks';
import { DASH_SIGNAL } from './extensions/dash';
import { SwingEffects } from './extensions/swing-effects';
import { SWING_SIGNALS } from './extensions/basic-attack';
import { BladeEffects } from './extensions/blade-effects';
import { COMBO_SIGNALS, isCut } from './extensions/combo';
import { WAVE_SIGNAL, waveOn } from './extensions/waves';
import { Hud } from './ui/hud';
import { UnrecalledPlay } from './play/unrecalled-play';
import { FeelKnobs, feelTunables } from './play/tuning';
import { ArenaPanel } from './play/arena-panel';
import { TuningPanel } from '../../engine/ui/tuning-panel';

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
);

// The HUD, the stick and the buttons follow the kind of input used last (`theme.css`).
controls.onScheme((scheme) => (document.body.dataset.controls = scheme));

// With `?debug`, panels tune how fighting feels while it's played, a few big knobs and presets with the details folded
// away, and set the arena up, its switches kept on the device so a reload plays the arena as it was left.
const arena = new URLSearchParams(location.search).has('debug') ? new ArenaPanel(state, platform, (command) => game.send(command), (on) => game.showDebugOverlay(on)) : null;
if (arena) {
  const details = feelTunables(state, PUNCH_IMPACT, PUNCH_CHARGE, LINK_LOOK);
  const knobs = new FeelKnobs(details);
  const panels = document.createElement('div');
  panels.className = 'tuning-panels';
  document.body.append(panels);
  new TuningPanel(panels, 'Tune', knobs.tunables(), {
    className: 'tuning',
    actions: knobs.presetActions(),
    details: { label: 'Details', tunables: details },
    copy: () => knobs.json(),
  });
  new TuningPanel(panels, 'Arena', [], { className: 'tuning', actions: arena.actions(), copy: () => arena.json() });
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

const kindOf = (enemyId: number | undefined): string | undefined => currentLevel(state).enemies.find((e) => e.id === enemyId)?.kind;
const swingEffects = new SwingEffects(game, CORE_COLOUR, { punch: PUNCH_IMPACT, hook: HOOK_IMPACT, slam: SLAM_IMPACT }, HIT_CLIPS, {
  look: PUNCH_CHARGE,
  colour: CHARGE_COLOUR,
  fizzled: () => {
    stopWindUp();
    sfx.fizzle();
  },
}, PUNCH_DUST_COLOUR);
const bladeEffects = new BladeEffects(game, PLASMA_BLADE, BLADE_HIT, SLAM, CORE_COLOUR, CHARGE_COLOUR, PUNCH_DUST_COLOUR);
const linkEffects = new LinkEffects(game, CORE_COLOUR, BROKEN_SPARK_COLOUR, CARRIER_LOOK, LINK_LOOK, LINK_CLIPS);
const carrierMarks = new CarrierMarks(game, CARRIER_LOOK);

/** Unrecalled's sounds for the rules' events. */
function playSounds(events: SimEvent[]): void {
  // A blow of U-7's fists or blade has its own sound, once however many machines it lands on, in place of their clanks.
  const landed = (cuts: boolean) =>
    events.some((e) => e.type === 'Signal' && e.name === SWING_SIGNALS.landed && isCut(e.kind) === cuts);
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
        if (e.name === LINK_SIGNALS.handIn || e.name === SALVAGE_SIGNALS.started) sfx.crackle();
        if (e.name === PART_SIGNALS.taken) sfx.cache();
        if (e.name === DASH_SIGNAL) sfx.zap();
        if (e.name === SWING_SIGNALS.missed) {
          if (isCut(e.kind)) sfx.swish();
          else sfx.whoosh();
        }
        if (windingFist(e, state.hero.id)) {
          stopWindUp = sfx.windUp(e.seconds!);
        }
        if (e.name === COMBO_SIGNALS.bladeOut) sfx.shing();
        if (e.name === COMBO_SIGNALS.bladeIn) sfx.bladeFold();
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
  bladeEffects.react(events);
  for (const e of events) {
    switch (e.type) {
      case 'EnemyDamaged': {
        const kind = kindOf(e.enemyId);
        // A hit on a carrier already as low as U-7's fists take it deals nothing, and shows no number.
        if (e.amount === 0) break;
        labels.text(e.x, e.y, 40 * PX * (kind ? view.scaleOf(kind) : 1), String(e.amount), e.crit ? '#ffd070' : '#dfe7ee', e.crit ? 20 : 15);
        break;
      }
      case 'Signal': {
        const kind = kindOf(e.enemyId);
        if (e.name === PART_SIGNALS.taken && kind) {
          const part = partOf(state, kind);
          labels.text(e.x, e.y, 60 * PX * view.scaleOf(kind), `+ ${PART_NAMES[part ?? ''] ?? part}`, '#8ae8ff', 16);
        }
        if (e.name === WAVE_SIGNAL) {
          const wave = waveOn(state, state.levelId) || 1;
          hud.banner(`Wave ${wave}`, wave === 1 ? 'Machines incoming' : 'More of them', 1.5);
        }
        break;
      }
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
  update: (s) => hud.update(s),
  draw: (alpha, frameSeconds) => {
    swingEffects.draw(frameSeconds);
    bladeEffects.draw(frameSeconds);
    linkEffects.draw(frameSeconds);
    carrierMarks.draw(alpha, frameSeconds);
    // U-7's light is its core's, so it goes out with the core when U-7 falls.
    game.renderer.dimViewerLight(heroGlow.draw(state.hero.dead, frameSeconds));
  },
  onStart() {
    synth.unlock();
    $('title').hidden = true;
    arena?.start();
    const { level } = currentLevel(state);
    hud.banner(level.name, level.subtitle, 3);
  },
});
