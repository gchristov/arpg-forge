import { advance, createFixedLoop } from '../core/loop';
import type { Vec2 } from '../core/math';
import { PointerInput, type PressClaim } from '../input/pointer';
import type { Platform } from '../platform/platform';
import { webPlatform } from '../platform/web';
import { cameraFromQuery } from '../render/camera-angle';
import { DebugOverlay } from '../render/debug-overlay';
import type { Look } from '../render/look';
import { ModelLibrary } from '../render/models';
import { SceneRenderer } from '../render/scene-renderer';
import { WorldLabels, type FloatingTextLook, type Project } from '../ui/world-labels';
import type { Level, LevelLight } from '../world/level';
import { Pause } from './pause';

/** What the engine gives a game's play to work with: what it draws on, and how it sends the player's commands. */
export interface Stage<C> {
  readonly renderer: SceneRenderer;
  readonly labels: WorldLabels;
  readonly project: Project;
  /** The game's models, each there once it has loaded. */
  readonly models: ModelLibrary;
  /** The page address's query, for a game's own shortcuts such as `?step=`. */
  readonly params: URLSearchParams;
  /** Queues a command for the next step. */
  send(command: C): void;
  /** Offers presses on the world to `claim` before they become taps or held pointers, such as for an on-screen stick. */
  claimPresses(claim: PressClaim): void;
}

/**
 * A game's play: its rules, what it draws of them and what the player's taps mean, all the game's own. The engine runs
 * it at a fixed rate and draws the world it describes; it never looks inside the state or the commands.
 */
export interface Play<C, E extends { type: string }, H> {
  /** What the game plays on, as plain data; `?debug` shows it as `window.game.state`. */
  readonly state: unknown;
  /** Takes the game's own reactions, such as its sounds and HUD, once they're made. */
  listen(hooks: H): void;
  /** Called when play starts, after the title screen. */
  start(): void;
  /** Advances the rules one fixed step with the commands sent since the last, holding the ground point `held`. */
  step(commands: C[], held: Vec2 | null, dt: number): E[];
  /** Shows a step's events in the world. */
  react(events: E[]): void;
  /** Places everything for a frame, `alpha` of the way from the previous step to the latest. */
  draw(alpha: number, frameSeconds: number, stepSeconds: number): void;
  /** Called every frame once it's drawn, for example to update the HUD. */
  afterFrame(): void;
  /** Shows the current level from scratch, for the start, once the models are in and after moving between levels. */
  showLevel(): void;
  /** The level being played, for the engine's own checks such as `?debug&lights=N`. */
  level(): Level;
  /** Where the player is, `alpha` of the way between steps: the camera follows it and the player's light shines there. */
  viewer(alpha: number, out: Vec2): Vec2;
  /** The command a tap on the world at this screen point becomes, or null. */
  tap(x: number, y: number): C | null;
  /** The ground point a pointer held at this screen point keeps the player going to, or null. */
  held(screen: Vec2 | null): Vec2 | null;
  /** A line for the `?debug` overlay, such as how many of something there are. */
  debugNote?(): string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPlay = Play<any, any, any>;
type CommandOf<P> = P extends Play<infer C, { type: string }, unknown> ? C : never;
type HooksOf<P> = P extends Play<unknown, { type: string }, infer H> ? H : never;

export interface GameSetup<P extends AnyPlay> {
  canvas: HTMLCanvasElement;
  /** Names the game's saved settings, so games on the same site don't share them. */
  saveKey: string;
  look: Look;
  /** URLs of the game's models, by name. */
  models: Record<string, string>;
  /** How text floating up from the world, such as numbers, rises and fades. */
  floatingText: FloatingTextLook;
  /** Makes the game's play, once the engine has made what it draws on. */
  play(stage: Stage<CommandOf<P>>): P;
}

/**
 * A running game: its play at a fixed rate, the world drawn every frame, and taps and held pointers handed to the play.
 * The play waits until `start`, typically from a title screen, and models load meanwhile.
 *
 * With `?debug` in the page URL it shows frame timings and exposes `window.game` (`state`, `send`, `start`) for
 * scripted checks. `?debug&lights=N` scatters N extra lights and `?debug&resolution=N` draws N pixels per screen point.
 */
export class Game<P extends AnyPlay> {
  readonly play: P;
  readonly renderer: SceneRenderer;
  readonly labels: WorldLabels;
  readonly platform: Platform;
  /** Resolves once every model has loaded or failed; the game can start then. */
  readonly modelsLoaded: Promise<void>;
  readonly project: Project;
  private readonly pointer: PointerInput;
  private readonly pending: CommandOf<P>[] = [];
  private readonly debug: DebugOverlay | null;
  private started = false;
  /** Where the camera looks instead of at the player, such as for a moment the game shows; null follows the player. */
  private cameraFocus: { x: number; y: number } | null = null;
  /** The next frame jumps the camera to where it looks rather than easing there. */
  private cutting = false;
  private readonly models = new ModelLibrary();
  private readonly viewerAt: Vec2 = { x: 0, y: 0 };
  private readonly stops = new Pause();

  constructor(setup: GameSetup<P>) {
    const params = new URLSearchParams(location.search);
    const debugMode = params.has('debug');
    const camera = cameraFromQuery(setup.look.camera, params);
    this.renderer = new SceneRenderer(setup.canvas, setup.look, this.models, camera);
    this.modelsLoaded = this.models.load(setup.models);
    this.pointer = new PointerInput(setup.canvas);
    this.labels = new WorldLabels(document.body, setup.floatingText);
    this.platform = webPlatform(setup.saveKey);
    this.debug = debugMode ? new DebugOverlay(document.body) : null;
    this.project = (x, y, height, out) => this.renderer.screenPosition(x, y, height, out);
    this.play = setup.play({
      renderer: this.renderer, labels: this.labels, project: this.project, models: this.models, params,
      send: (command) => this.send(command),
      claimPresses: (claim) => this.pointer.addClaim(claim),
    });

    if (debugMode) Object.assign(window, { game: { state: this.play.state, send: (c: CommandOf<P>) => this.send(c), start: () => this.start() } });
    const resolution = debugMode ? Number(params.get('resolution')) || 0 : 0;
    const fit = (): void => this.renderer.resize(innerWidth, innerHeight, resolution || devicePixelRatio);
    addEventListener('resize', fit);
    fit();
    const extraLights = debugMode ? this.scatteredLights(Number(params.get('lights') ?? 0)) : [];
    this.play.showLevel();
    this.renderer.addLights(extraLights);
    // Shown again once models are in, so the level is drawn with them behind the title screen.
    void this.modelsLoaded.then(() => {
      this.play.showLevel();
      this.renderer.addLights(extraLights);
    });
  }

  /** What the play plays on. */
  get state(): P['state'] {
    return this.play.state;
  }

  /** Queues a command for the next step, such as one from a HUD button. Ignored until the game starts. */
  send(command: CommandOf<P>): void {
    this.pending.push(command);
  }

  /** Starts drawing and listening to the player, with the game's own reactions. */
  run(hooks: HooksOf<P>): void {
    this.play.listen(hooks);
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

  /** Points the camera at `focus`, or back at the player with null, at once rather than easing there, as a film cuts. */
  cutTo(focus: { x: number; y: number } | null): void {
    this.cameraFocus = focus;
    this.cutting = true;
  }

  /**
   * Stops the game for `seconds`, rules and picture alike, such as for a brief freeze as a heavy blow lands; input is
   * kept for when it goes on. A shorter stop doesn't cut short a longer one under way.
   */
  pause(seconds: number): void {
    this.stops.stopFor(seconds);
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
    this.play.start();
  }

  private frame(loop: ReturnType<typeof createFixedLoop>, now: number, frameSeconds: number): void {
    const { play, renderer, debug } = this;
    for (const tap of this.pointer.takeTaps()) {
      const command = play.tap(tap.x, tap.y);
      if (command) this.pending.push(command);
    }
    if (!this.started) this.pending.length = 0;
    const held = play.held(this.pointer.held());
    const t0 = performance.now();
    const seconds = this.stops.pass(frameSeconds);
    const alpha = this.started
      ? advance(loop, seconds, (dt) => this.react(play.step(this.pending.splice(0), held, dt)))
      : 1;
    const t1 = performance.now();
    play.draw(alpha, seconds, loop.stepSeconds);
    const viewer = play.viewer(alpha, this.viewerAt);
    renderer.follow(this.cameraFocus?.x ?? viewer.x, this.cameraFocus?.y ?? viewer.y, seconds, this.cutting);
    this.cutting = false;
    renderer.lightViewer(viewer.x, viewer.y);
    renderer.render(now / 1000 - this.stops.stoppedSeconds, seconds);
    this.labels.update(this.project, seconds);
    play.afterFrame();
    if (debug) {
      const { calls, triangles } = renderer.stats();
      debug.note(`${calls} draw calls  ${(triangles / 1000).toFixed(0)}k triangles  ${play.debugNote?.() ?? ''}`);
    }
    debug?.record(frameSeconds * 1000, t1 - t0, performance.now() - t1);
  }

  private react(events: { type: string }[]): void {
    if (this.debug) for (const e of events) this.debug.mark(e.type);
    this.play.react(events);
  }

  /** Extra flickering lights scattered over the start level, to check lighting cost stays flat. */
  private scatteredLights(count: number): LevelLight[] {
    const { map, lights } = this.play.level();
    const colours = [...new Set(lights.map((l) => l.colour))];
    if (!colours.length) return [];
    return Array.from({ length: count }, (_, i) => ({
      x: Math.random() * map.width, y: Math.random() * map.height, radius: 2.5, intensity: 0.8,
      colour: colours[i % colours.length]!, flicker: 1, seed: i,
    }));
  }
}
