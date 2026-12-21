import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import { Synth } from '../../engine/audio/synth';
import { Game } from '../../engine/game/game';
import { PX } from './art/pixel';
import { findEnemy } from './rules/combat';
import { servicePrice } from './rules/interaction';
import { currentLevel, type RefusalReason, type SimEvent } from './rules/state';
import { ConversationView } from './story/runner/conversation-view';
import { StoryRunner } from './story/runner/story-runner';
import { DialogBox } from './ui/dialog-box';
import { PRINTING, SPEAKING } from './ui/typewriter';
import { BROKEN_SPARK_COLOUR, CHARGE_COLOUR, CORE_COLOUR, heroGlow, MACHINE_SHOTS, MODEL_URLS, PUNCH_CHARGE, PUNCH_DUST_COLOUR, PUNCH_IMPACT, SCAN_COLOUR, SCANNER_EYES, SHOT_HEIGHT, unrecalledLook } from './art/look';
import { BLADE_HIT, HIT_CLIPS, HOOK_IMPACT, PLASMA_BLADE, SLAM, SLAM_IMPACT } from './art/combo-look';
import { chainsawEngine } from './audio/chainsaw';
import { unrecalledSounds } from './audio/sounds';
import { ENDING, levelUp, MACHINE_SCANS, scrapDropped, waveArrived } from './story/lines';
import { NPCS, PEOPLE } from './story/people';
import { UPRIVER } from './story/quest';
import { RULES } from './story/rules';
import { THINGS } from './story/things';
import { VOICES } from './story/voices';
import { PART_NAMES, WEAPON_NAMES } from './content/hero';
import { placeOf, type Place } from './content/places';
import { unrecalledContent } from './content/world';
import { drawPortraits } from './ui/portrait-drawing';
import { ARENA, armForPractice, readyForPractice } from './levels/arena';
import { LAB } from './levels/lab';
import type { GameAction } from './extensions/actions';
import { AssemblyWakes } from './extensions/assembly-wakes';
import { BlastEffects } from './extensions/blast-effects';
import { isBlow } from './extensions/blaster';
import { canLink, linkCommand, LINK_SIGNALS } from './extensions/link';
import { linkAction } from './extensions/link-target';
import { partOf, salvageCommand, SALVAGE_SIGNALS, wreckAt } from './extensions/salvage';
import { fistOf } from './extensions/punch-wind-up';
import { LinkEffects } from './extensions/link-effects';
import { DASH_SIGNAL } from './extensions/dash';
import { SwingEffects } from './extensions/swing-effects';
import { SWING_SIGNALS } from './extensions/basic-attack';
import { BladeEffects } from './extensions/blade-effects';
import { COMBO_SIGNALS, isCut } from './extensions/combo';
import { WAVE_SIGNAL, waveOn } from './extensions/waves';
import { CutSpray } from './extensions/cut-spray';
import { MachineScans } from './extensions/machine-scans';
import { MachineShots } from './extensions/machine-shots';
import { Hud } from './ui/hud';
import { Portraits } from './ui/portraits';
import { UnrecalledPlay } from './play/unrecalled-play';
import { FeelKnobs, feelTunables } from './play/tuning';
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
const { view } = game.play;
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const dialog = new DialogBox({ root: $('dialog'), title: $('dlgT'), text: $('dlgP'), choices: $('dlgO') }, SPEAKING);
const portraits = new Portraits(async (sitters) => drawPortraits(await game.loadedModels(), sitters));
const { controls } = game.play;
const hud = new Hud(
  (command) => game.send(command),
  (held) => {
    controls.attackHeld = held;
    if (!held) return;
    dialog.close();
    game.send({ type: 'attackNearest' });
  },
  {
    portraitOf: (from) => portraits.of(from),
    // Machines print their words, as a terminal does.
    paceOf: (from) => (from?.voice === 'foundry' ? PRINTING : SPEAKING),
  },
);

// The HUD, the stick and the buttons follow the kind of input used last (`theme.css`).
controls.onScheme((scheme) => (document.body.dataset.controls = scheme));

// The practice arena and the feel lab, reached only by their addresses, are for fighting: no story runs there.
const practising = state.levelId === ARENA || state.levelId === LAB;
hud.objectiveShown = !practising;
const params = new URLSearchParams(location.search);
const weapon = params.get('weapon');
if (state.levelId === ARENA) readyForPractice(state, weapon);
if (state.levelId === LAB) armForPractice(state, weapon);
// With `?debug`, a panel tunes how fighting feels while it's played: a few big knobs and presets, the details folded away.
if (params.has('debug')) {
  const details = feelTunables(state, PUNCH_IMPACT, PUNCH_CHARGE);
  const knobs = new FeelKnobs(details);
  new TuningPanel(document.body, 'Tune', knobs.tunables(), {
    className: 'tuning',
    actions: knobs.presetActions(),
    details: { label: 'Details', tunables: details },
    copy: () => knobs.json(),
  });
}
/** How Link is started, for trying each: by its button, by tapping a broken machine or a wreck, or either (the default). */
const linkBy = params.get('link') === 'button' || params.get('link') === 'tap' ? params.get('link') : 'both';
hud.linkButtonShown = linkBy !== 'tap';

const synth = new Synth();
// Sound is off while it waits for its own pass: nothing plays, and the sound button is hidden.
const SOUND_OFFERED = false;
synth.muted = !SOUND_OFFERED || platform.load('muted') !== 'false';
const sfx = unrecalledSounds(synth);
/** Cuts short the sound of U-7's fist charging, for a charge that fizzles out. */
let stopWindUp = (): void => {};
const chainsaw = chainsawEngine(synth);
let playing = false;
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
  noResource: 'No charge',
  noHealingItems: 'No patch kits',
  fullHealth: 'Already patched up',
};

const kindOf = (enemyId: number | undefined): string | undefined => currentLevel(state).enemies.find((e) => e.id === enemyId)?.kind;
/** Whether the machine with this id looks U-7 over with a beam when it recognises it. */
const scans = (enemyId: number | undefined): boolean => enemyId !== undefined && SCANNER_EYES[kindOf(enemyId) ?? ''] !== undefined;
const machineScans = new MachineScans(game, unrecalledLook, SCANNER_EYES, SCAN_COLOUR);
const machineShots = new MachineShots(game, MACHINE_SHOTS, SCANNER_EYES, SHOT_HEIGHT);
const cutSpray = new CutSpray(game, unrecalledLook);
const blastEffects = new BlastEffects(game, CORE_COLOUR);
const swingEffects = new SwingEffects(game, CORE_COLOUR, { punch: PUNCH_IMPACT, hook: HOOK_IMPACT, slam: SLAM_IMPACT }, HIT_CLIPS, {
  look: PUNCH_CHARGE,
  colour: CHARGE_COLOUR,
  fizzled: () => {
    stopWindUp();
    sfx.fizzle();
  },
}, PUNCH_DUST_COLOUR);
const bladeEffects = new BladeEffects(game, PLASMA_BLADE, BLADE_HIT, SLAM, CORE_COLOUR, CHARGE_COLOUR, PUNCH_DUST_COLOUR);
const linkEffects = new LinkEffects(game, CORE_COLOUR, BROKEN_SPARK_COLOUR);

/** Shows conversations and readings in the dialogue box, with a portrait for people and every page kept in the log. */
const conversation = new ConversationView(dialog, {
  send: (command) => game.send(command),
  price: (npcId, index) => {
    const npc = currentLevel(state).npcs.find((n) => n.id === npcId);
    const service = npc && NPCS[npc.kind]?.services[index];
    return service ? servicePrice(state.hero, service) : 0;
  },
  money: () => state.hero.gold,
  pace: (talk) => (talk.screen ? PRINTING : talk.written ? null : SPEAKING),
  onPage: (talk, text) => {
    hud.remember(text, { name: talk.title, voice: 'page' });
    showPortrait(talk.screen || talk.written ? undefined : portraits.ofName(talk.title));
    $('dialog').classList.toggle('screen', Boolean(talk.screen));
  },
});

/** The speaker's face beside a page of dialogue; signs and screens have none. */
function showPortrait(url: string | undefined): void {
  const picture = $('dlgPic') as HTMLImageElement;
  picture.hidden = !url;
  $('dialog').classList.toggle('pictured', Boolean(url));
  if (url) picture.src = url;
}

/** After a purchase: getting patched up closes the dialogue, other services refresh it with the new prices. */
function reactToService(npcId: number, index: number, x: number, y: number): void {
  const npc = currentLevel(state).npcs.find((n) => n.id === npcId);
  const service = npc && NPCS[npc.kind]?.services[index];
  if (!service) return;
  if (service.type === 'restore') {
    labels.text(x, y, 46 * PX, 'Patched up', '#7ae08a', 15);
    dialog.close();
    return;
  }
  if (service.type === 'upgradeMelee') labels.text(x, y, 46 * PX, 'Upgraded', '#e8c870', 15);
  if (dialog.npcId === npcId) story.talk(npcId);
}

/** Where U-7 was last frame: the place, which level it's on, and how far east. */
let place: { at: Place; levelId: string; x: number } | null = null;

/**
 * Banners the place U-7 has walked into within a level, such as from the town into the woods. Moving between
 * levels has its own banner, and getting back up after a fall moves U-7 further than a walk does.
 */
function showPlace(): void {
  const at = placeOf(state, place?.at ?? null);
  const walked = place !== null && place.levelId === state.levelId && Math.abs(state.hero.x - place.x) < 1;
  if (walked && at.name !== place!.at.name) hud.banner(at.name, at.subtitle, 2);
  place = { at, levelId: state.levelId, x: state.hero.x };
}

/** The Assembly upriver waking a storey at a time in the last scene: one of Unrecalled's own actions. */
const assemblyWakes = new AssemblyWakes(game, {
  light: () => {
    sfx.clank();
    sfx.slam();
  },
  awake: () => {
    sfx.slam();
    sfx.siren();
  },
});

/** Unrecalled's story: what people say, what things show, its rules and its scenes (`story/`). */
const story = new StoryRunner(RULES, {
  state,
  send: (command) => game.send(command),
  conversation,
  people: PEOPLE,
  things: THINGS,
  voices: VOICES,
  say: (text, from) => hud.say(text, from),
  quiet: () => hud.quiet,
  banner: (title, subtitle, seconds) => hud.banner(title, subtitle, seconds),
  sound: () => {},
  cinematic: (on) => {
    if (on) dialog.close();
    document.body.classList.toggle('cinematic', on);
  },
  cut: (point, closeness) => {
    game.cutTo(point);
    if (closeness !== undefined) game.renderer.setCloseness(closeness);
  },
  fade: (how) => {
    const curtain = $('curtain');
    if (how === 'out') {
      curtain.classList.add('closing');
      return;
    }
    // Up from black: shut at once, then let the curtain's own transition lift it.
    curtain.classList.remove('closing');
    curtain.classList.add('shut');
    requestAnimationFrame(() => requestAnimationFrame(() => curtain.classList.remove('shut')));
  },
  // Unrecalled's own actions, named in extensions/actions.ts and listed in EXTENSIONS.md.
  actions: {
    // The EMP's button waits until it has burst out once, after the override.
    withholdEmp: () => {
      hud.empWithheld = true;
    },
    showEmp: () => {
      hud.empWithheld = false;
    },
    assemblyWakes: () => assemblyWakes.play(performance.now()),
    endCard: () => {
      $('endT').textContent = ENDING.title;
      $('endS').textContent = ENDING.subtitle;
      $('endThanks').textContent = ENDING.thanks;
      $('end').hidden = false;
    },
  } satisfies Record<GameAction, () => void | Promise<void>>,
});

// Tapping the closing card starts the game again from the beginning.
$('end').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  location.assign(location.pathname);
});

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
      case 'Swung':
        if (e.actorId === state.hero.id) sfx.rev();
        break;
      case 'EnemyDamaged':
        if (!punched && !cut) sfx.clank();
        break;
      case 'HeroHurt':
        sfx.hurt();
        break;
      case 'SkillUsed':
        if (e.skill === 'emp') sfx.emp();
        else sfx.zap();
        break;
      case 'Exploded':
        sfx.crackle();
        break;
      case 'PickedUp':
        if (e.kind === 'gold') sfx.scrap();
        else if (e.kind === 'healingItem') sfx.patch();
        else sfx.swap();
        break;
      case 'WeaponSwapped':
        sfx.swap();
        break;
      case 'Healed':
        sfx.patch();
        break;
      case 'LevelUp':
        sfx.level();
        break;
      case 'TransitionStarted':
        sfx.door();
        break;
      case 'HeroDied':
        sfx.powerDown();
        break;
      case 'ShotFired':
        sfx.pew();
        break;
      case 'Signal':
        if (e.name === 'alarm') sfx.siren();
        if (isBlow(e.name) || e.name === LINK_SIGNALS.finished) sfx.slam();
        if (e.name === LINK_SIGNALS.handIn || e.name === SALVAGE_SIGNALS.started) sfx.crackle();
        if (e.name === SALVAGE_SIGNALS.taken) sfx.cache();
        if (e.name === DASH_SIGNAL) sfx.zap();
        if (e.name === SWING_SIGNALS.missed) {
          if (isCut(e.kind)) sfx.swish();
          else sfx.whoosh();
        }
        if (e.name === SWING_SIGNALS.swung && e.actorId === state.hero.id && fistOf(e) && (e.seconds ?? 0) > 0) {
          stopWindUp = sfx.windUp(e.seconds!);
        }
        if (e.name === COMBO_SIGNALS.bladeOut) sfx.shing();
        if (e.name === COMBO_SIGNALS.bladeIn) sfx.bladeFold();
        if (e.name === 'recognised' && scans(e.enemyId)) sfx.scan();
        break;
      case 'EnemyAlerted':
        sfx.beep();
        break;
      case 'ContainerOpened':
        sfx.cache();
        break;
      case 'Read':
        sfx.read();
        break;
      case 'PortalLocked':
        sfx.sealed();
        break;
      case 'Refused':
        if (e.reason !== 'fullHealth') sfx.deny();
        break;
      case 'ServiceUsed':
        sfx.cache();
        break;
    }
  }
}

/** Unrecalled's words and banners for the rules' events; the engine shows the rest in the world. */
function react(events: SimEvent[]): void {
  playSounds(events);
  blastEffects.react(events);
  linkEffects.react(events);
  swingEffects.react(events);
  bladeEffects.react(events);
  machineShots.react(events);
  if (!practising) story.react(events);
  for (const e of events) {
    switch (e.type) {
      case 'EnteredLevel': {
        const { level } = currentLevel(state);
        const walkedIn = !state.hero.dead && events.every((other) => other.type !== 'HeroRespawned');
        if (walkedIn && e.levelId !== UPRIVER.levelId) hud.banner(level.name, level.subtitle, 2);
        break;
      }
      case 'EnemyDamaged': {
        const kind = kindOf(e.enemyId);
        labels.text(e.x, e.y, 40 * PX * (kind ? view.scaleOf(kind) : 1), String(e.amount), e.crit ? '#ffd070' : '#dfe7ee', e.crit ? 20 : 15);
        break;
      }
      case 'Signal': {
        const kind = kindOf(e.enemyId);
        if (e.name === 'recognised' && kind && scans(e.enemyId)) labels.text(e.x, e.y, 70 * PX * view.scaleOf(kind), MACHINE_SCANS, '#ff8a6a', 15);
        if (e.name === SALVAGE_SIGNALS.taken && kind) {
          const part = partOf(state, kind);
          labels.text(e.x, e.y, 60 * PX * view.scaleOf(kind), `+ ${PART_NAMES[part ?? ''] ?? part}`, '#8ae8ff', 16);
        }
        if (e.name === WAVE_SIGNAL) {
          const { title, subtitle } = waveArrived(waveOn(state, state.levelId) || 1);
          hud.banner(title, subtitle, 1.5);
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
        labels.text(state.hero.x, state.hero.y, 70 * PX, levelUp(e.level), '#e8c870', 18);
        break;
      case 'PickedUp':
        if (e.kind === 'gold') labels.text(e.x, e.y, 30 * PX, `+${e.amount} scrap`, '#e8c870', 13);
        else if (e.kind === 'healingItem') labels.text(e.x, e.y, 30 * PX, '+1 patch kit', '#7ae08a', 13);
        else labels.text(e.x, e.y, 30 * PX, `+ ${WEAPON_NAMES[e.weapon!]?.name ?? e.weapon}`, '#e8c870', 15);
        break;
      case 'WeaponSwapped':
        labels.text(e.x, e.y, 60 * PX, WEAPON_NAMES[e.weapon]?.name ?? e.weapon, '#e8c870', 14);
        break;
      case 'HeroDied':
        dialog.close();
        hud.hideBanner();
        break;
      case 'ServiceUsed':
        reactToService(e.npcId, e.service, e.x, e.y);
        break;
      case 'HeroRespawned':
        if (e.goldLost) hud.say(scrapDropped(e.goldLost));
        break;
    }
  }
}

game.run({
  react,
  update: (s) => {
    showPlace();
    hud.update(s, place!.at.name);
    chainsaw.update(s, playing);
    assemblyWakes.update(performance.now());
  },
  draw: (alpha, frameSeconds) => {
    machineScans.draw(alpha);
    machineShots.draw(alpha, frameSeconds);
    cutSpray.draw(frameSeconds);
    blastEffects.draw(frameSeconds);
    swingEffects.draw(frameSeconds);
    bladeEffects.draw(frameSeconds);
    linkEffects.draw(frameSeconds, linkAction(state)?.target ?? null);
    // U-7's light is its core's, so it goes out with the core when U-7 falls.
    game.renderer.dimViewerLight(heroGlow.draw(state.hero.dead, frameSeconds));
  },
  onStart() {
    synth.unlock();
    playing = true;
    $('title').hidden = true;
    const { level } = currentLevel(state);
    hud.banner(level.name, level.subtitle, 3);
    if (!practising) story.start();
  },
  // Tapping the world or pushing the stick walks away from a conversation, which can be picked up again by talking.
  // Things read and scenes stay until their own button closes them, and the tap or push is dropped, so a line can't be
  // lost to a stray tap. With a mouse, a click on a machine Link can finish finishes it, and one on a wreck with a part
  // salvages it, unless Link is only by its button.
  commandForTap: (command) => {
    if (linkBy === 'button') return command;
    const tapped = command.type === 'attack' ? findEnemy(state, command.enemyId) : null;
    if (tapped && canLink(state, tapped)) return linkCommand(tapped.id);
    const wreck = command.type === 'walk' ? wreckAt(state, command.x, command.y) : null;
    return wreck ? salvageCommand(wreck.id) : command;
  },
  onWorldTap: () => {
    if (story.inScene) return false;
    if ($('dialog').hidden) return true;
    if (dialog.npcId === null) return false;
    dialog.close();
    return true;
  },
});
