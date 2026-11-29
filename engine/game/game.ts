import { advance, createFixedLoop } from '../core/loop';
import { lerp, type Vec2 } from '../core/math';
import { bindKeys } from '../input/keys';
import { PointerInput } from '../input/pointer';
import type { Platform } from '../platform/platform';
import { webPlatform } from '../platform/web';
import { cameraFromQuery, ISOMETRIC_CAMERA } from '../render/camera-angle';
import { DebugOverlay } from '../render/debug-overlay';
import type { Look } from '../render/look';
import { ModelLibrary } from '../render/models';
import { SceneRenderer } from '../render/scene-renderer';
import type { GameContent } from '../sim/content';
import { createGameState } from '../sim/setup';
import { jumpToStep, removeEnemies } from '../sim/shortcuts';
import { currentLevel, type Command, type GameState, type SimEvent } from '../sim/state';
import { step, type Step } from '../sim/step';
import { ScreenFade } from '../ui/fade';
import { WorldLabels, type Project } from '../ui/world-labels';
import { tapCommand } from './tap-command';
import { noMarks, WorldView, type LevelMarks } from './world-view';

const FADE_SECONDS = 0.3;

export interface GameSetup {
  canvas: HTMLCanvasElement;
  /** Names the game's saved settings, so games on the same site don't share them. */
  saveKey: string;
  content: GameContent;
  /** The game's own rules; the engine's old shared ones if not given, until every game has its own. */
  rules?: GameRules;
  /** The marks the game has set on the hero's level, such as its alarm, for the lights and mood waiting for them; none if not given. */
  levelMarks?: LevelMarks;
  look: Look;
  /** URLs of the game's models, by name. */
  models: Record<string, string>;
  /**
   * Whether a tap anywhere on a building walks in through its door, or only a tap round its entrance does and a tap on
   * the building walks to the ground it hides. Yes if not given.
   */
  buildingsEnterOnTap?: boolean;
}

/** A game's rules: how its state starts, how it advances each fixed step, and the shortcuts the page's address asks for. */
export interface GameRules {
  newState(content: GameContent, seed: number, startLevel: string): GameState;
  step: Step;
  /** Puts the story at this step, as if it had been played to there, for `?step=`. */
  jumpToStep(state: GameState, step: number): void;
  /** Takes every enemy out of the game, for `?noEnemies`. */
  removeEnemies(state: GameState): void;
}

const SHARED_RULES: GameRules = { newState: createGameState, step, jumpToStep, removeEnemies };

/** What the game does on top of what the engine shows: sounds, text, its HUD and dialogue. */
export interface GameHooks {
  /** Called with each step's events, after the engine has shown them in the world. */
  react(events: SimEvent[]): void;
  /** Called every frame after drawing, for example to update the HUD. */
  update(state: GameState): void;
  /**
   * Called every frame while the world is drawn, for a game drawing its own things in it: `alpha` is how far the frame
   * is between the last two steps, for drawing moving things where they are now, and `frameSeconds` how long the frame is.
   */
  draw?(alpha: number, frameSeconds: number): void;
  /** Called when play starts, after the title screen. */
  onStart?(): void;
  /**
   * Called when a tap on the world is about to become a command, for example to close a dialogue. Returning false
   * drops the tap, for example while something is open that only its own button closes.
   */
  onWorldTap?(): boolean | void;
  /** Called with the command a tap on the world became, for the game to send its own instead, such as a move on a tapped enemy. */
  commandForTap?(command: Command): Command;
}

/**
 * A running game: the rules at a fixed rate, the world drawn every frame, and taps, held pointers and keys turned
 * into commands. The rules wait until `start`, typically from a title screen, and models load meanwhile.
 *
 * With `?debug` in the page URL it shows frame timings and exposes `window.game` (`state`, `send`, `start`) for
 * scripted checks. `#<level id>` starts in that level, `?step=N` (or the step's name) at step N of the story,
 * `?noEnemies` with no enemies, `?debug&lights=N` scatters N extra lights and `?debug&resolution=N` draws N pixels per
 * screen point.
 */
export class Game {
  readonly state: GameState;
  readonly renderer: SceneRenderer;
  readonly labels: WorldLabels;
  readonly platform: Platform;
  readonly view: WorldView;
  /** Resolves once every model has loaded or failed; the game can start then. */
  readonly modelsLoaded: Promise<void>;
  readonly project: Project;
  private readonly pointer: PointerInput;
  private readonly pending: Command[] = [];
  private readonly debug: DebugOverlay | null;
  private hooks: GameHooks | null = null;
  private started = false;
  /** Holding the pointer keeps walking only when the press started a walk. */
  private holdWalks = false;
  /** Where the camera looks instead of at the hero, such as for a moment the game shows; null follows the hero. */
  cameraFocus: { x: number; y: number } | null = null;
  /** The next frame jumps the camera to where it looks rather than easing there. */
  private cutting = false;
  private readonly models = new ModelLibrary();

  private readonly buildingsEnterOnTap: boolean;
  private readonly rules: GameRules;

  constructor(setup: GameSetup) {
    this.buildingsEnterOnTap = setup.buildingsEnterOnTap ?? true;
    this.rules = setup.rules ?? SHARED_RULES;
    const params = new URLSearchParams(location.search);
    const debugMode = params.has('debug');
    const camera = cameraFromQuery(setup.look.camera ?? ISOMETRIC_CAMERA, params);
    this.renderer = new SceneRenderer(setup.canvas, setup.look, this.models, camera);
    this.modelsLoaded = this.models.load(setup.models);
    this.pointer = new PointerInput(setup.canvas);
    this.labels = new WorldLabels(document.body);
    this.platform = webPlatform(setup.saveKey);
    this.debug = debugMode ? new DebugOverlay(document.body) : null;
    this.project = (x, y, height, out) => this.renderer.screenPosition(x, y, height, out);

    const { content } = setup;
    const jumpTo = location.hash.slice(1);
    const startLevel = content.levels.some((l) => l.level.id === jumpTo) ? jumpTo : content.startLevel;
    this.state = this.rules.newState(content, (Math.random() * 2 ** 32) >>> 0, startLevel);
    const startStep = params.get('step');
    // A step by its name or its number: `?step=sawFound` or `?step=5`. A name no step has is left alone.
    const named = this.state.rules.quest.findIndex((s) => s.id === startStep);
    if (startStep !== null && (/^\d+$/.test(startStep) || named >= 0)) {
      this.rules.jumpToStep(this.state, named >= 0 ? named : Number(startStep));
    }
    if (params.has('noEnemies')) this.rules.removeEnemies(this.state);
    if (debugMode) this.scatterLights(Number(params.get('lights') ?? 0));
    const fade = new ScreenFade(document.body, FADE_SECONDS);
    this.view = new WorldView(this.state, this.renderer, setup.look, this.labels, fade, this.project, setup.levelMarks ?? noMarks);

    if (debugMode) Object.assign(window, { game: { state: this.state, send: (c: Command) => this.send(c), start: () => this.start() } });
    // 1 heals, 2 and space attack, 3 onwards use the skills in order, and Q swaps weapons.
    bindKeys({
      q: () => this.send({ type: 'swapWeapon' }),
      '1': () => this.send({ type: 'heal' }),
      '2': () => this.send({ type: 'attackNearest' }),
      ' ': () => this.send({ type: 'attackNearest' }),
      ...Object.fromEntries(content.hero.skills.map((_, slot) => [String(slot + 3), () => this.send({ type: 'useSkill', slot })])),
    });
    const resolution = debugMode ? Number(params.get('resolution')) || 0 : 0;
    const fit = (): void => this.renderer.resize(innerWidth, innerHeight, resolution || devicePixelRatio);
    addEventListener('resize', fit);
    fit();
    this.view.showCurrentLevel();
    // Shown again once models are in, so the level is drawn with them behind the title screen.
    void this.modelsLoaded.then(() => this.view.showCurrentLevel());
  }

  /** Queues a command for the next step, such as one from a HUD button. Ignored until the game starts. */
  send(command: Command): void {
    this.pending.push(command);
  }

  /** Starts drawing and listening to the player, with the game's own reactions. */
  run(hooks: GameHooks): void {
    this.hooks = hooks;
    let last = performance.now();
    const loop = createFixedLoop();
    const frame = (now: number): void => {
      const frameSeconds = (now - last) / 1000;
      last = now;
      this.frame(loop, now, frameSeconds);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** Points the camera at `focus`, or back at the hero with null, at once rather than easing there, as a film cuts. */
  cutTo(focus: { x: number; y: number } | null): void {
    this.cameraFocus = focus;
    this.cutting = true;
  }

  /** The game's models once they have loaded, for a game to draw them in its own ways, such as speakers' portraits. */
  async loadedModels(): Promise<ModelLibrary> {
    await this.modelsLoaded;
    return this.models;
  }

  /** Starts play once the models have loaded. */
  async start(): Promise<void> {
    if (this.started) return;
    await this.modelsLoaded;
    if (this.started) return;
    this.started = true;
    this.hooks?.onStart?.();
  }

  private frame(loop: ReturnType<typeof createFixedLoop>, now: number, frameSeconds: number): void {
    const { state, renderer, debug } = this;
    for (const tap of this.pointer.takeTaps()) {
      const command = this.commandForTap(tap.x, tap.y);
      this.holdWalks = command?.type === 'walk';
      if (command) this.pending.push(command);
    }
    if (!this.started) this.pending.length = 0;
    const held = this.heldGroundPoint();
    const t0 = performance.now();
    const alpha = this.started
      ? advance(loop, frameSeconds, (dt) => this.react(this.rules.step(state, { commands: this.pending.splice(0), held }, dt)))
      : 1;
    const t1 = performance.now();
    this.view.draw(alpha, frameSeconds, loop.stepSeconds);
    this.hooks?.draw?.(alpha, frameSeconds);
    const heroX = lerp(state.hero.prevX, state.hero.x, alpha);
    const heroY = lerp(state.hero.prevY, state.hero.y, alpha);
    renderer.follow(this.cameraFocus?.x ?? heroX, this.cameraFocus?.y ?? heroY, frameSeconds, this.cutting);
    this.cutting = false;
    renderer.lightHero(heroX, heroY);
    renderer.render(now / 1000, frameSeconds);
    this.labels.update(this.project, frameSeconds);
    this.hooks?.update(state);
    if (debug) {
      const { calls, triangles } = renderer.stats();
      const alive = currentLevel(state).enemies.filter((e) => !e.dead).length;
      debug.note(`${calls} draw calls  ${(triangles / 1000).toFixed(0)}k triangles  ${alive} enemies`);
    }
    debug?.record(frameSeconds * 1000, t1 - t0, performance.now() - t1);
  }

  private react(events: SimEvent[]): void {
    if (this.debug) for (const e of events) this.debug.mark(e.type);
    this.view.react(events);
    this.hooks?.react(events);
  }

  /** While the rules move between levels taps do nothing, and once the hero has fallen any tap rises again. */
  private commandForTap(x: number, y: number): Command | null {
    if (this.state.transition) return null;
    if (this.state.hero.dead) return { type: 'respawn' };
    if (this.hooks?.onWorldTap?.() === false) return null;
    const command = tapCommand(this.state, this.renderer, (kind) => this.view.scaleOf(kind), x, y, (id) => this.view.sight.of(id) > 0.5, this.buildingsEnterOnTap);
    return command && this.hooks?.commandForTap ? this.hooks.commandForTap(command) : command;
  }

  private heldGroundPoint(): Vec2 | null {
    const held = this.pointer.held();
    if (!held || !this.holdWalks) return null;
    const picked = this.renderer.pick(held.x, held.y);
    if (!picked || ('structure' in picked && this.buildingsEnterOnTap)) return null;
    return picked.ground;
  }

  /** Scatters extra flickering lights over the start level, to check lighting cost stays flat. */
  private scatterLights(count: number): void {
    const { map, lights } = currentLevel(this.state).level;
    for (let i = 0; i < count; i++) {
      const colour = ['warm', 'purple', 'cold'][i % 3]!;
      lights.push({ x: Math.random() * map.width, y: Math.random() * map.height, radius: 2.5, intensity: 0.8, colour, flicker: 1, seed: i });
    }
  }
}
