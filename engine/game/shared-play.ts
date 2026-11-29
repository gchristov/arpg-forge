import { lerp, type Vec2 } from '../core/math';
import { bindKeys } from '../input/keys';
import type { GameContent } from '../sim/content';
import { createGameState } from '../sim/setup';
import { jumpToStep, removeEnemies } from '../sim/shortcuts';
import { currentLevel, type Command, type GameState, type SimEvent } from '../sim/state';
import { step, type Step } from '../sim/step';
import type { Level } from '../world/level';
import type { Play, Stage } from './game';
import { tapCommand } from './tap-command';
import { noMarks, WorldView, type LevelMarks } from './world-view';

/** What the game does on top of what its play shows: sounds, text, its HUD and dialogue. */
export interface GameHooks {
  /** Called with each step's events, after they've been shown in the world. */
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

export interface SharedPlaySetup {
  content: GameContent;
  /** The marks the game has set on the hero's level, such as its alarm, for the lights and mood waiting for them; none if not given. */
  levelMarks?: LevelMarks;
  /**
   * Whether a tap anywhere on a building walks in through its door, or only a tap round its entrance does and a tap on
   * the building walks to the ground it hides. Yes if not given.
   */
  buildingsEnterOnTap?: boolean;
}

/**
 * The play every game ran on before each game had its own: the engine's old shared rules, drawn by `WorldView`, with
 * taps on enemies, people and things. A game that owns its gameplay has its own copy instead.
 *
 * `#<level id>` starts in that level, `?step=N` (or the step's name) at step N of the story and `?noEnemies` with no
 * enemies.
 */
export class SharedPlay implements Play<Command, SimEvent, GameHooks> {
  readonly state: GameState;
  readonly view: WorldView;
  private hooks: GameHooks | null = null;
  /** Holding the pointer keeps walking only when the press started a walk. */
  private holdWalks = false;
  private readonly buildingsEnterOnTap: boolean;

  constructor(private readonly stage: Stage<Command>, setup: SharedPlaySetup) {
    this.buildingsEnterOnTap = setup.buildingsEnterOnTap ?? true;
    const { content } = setup;
    const { params } = stage;
    const jumpTo = location.hash.slice(1);
    const startLevel = content.levels.some((l) => l.level.id === jumpTo) ? jumpTo : content.startLevel;
    this.state = createGameState(content, (Math.random() * 2 ** 32) >>> 0, startLevel);
    const startStep = params.get('step');
    // A step by its name or its number: `?step=sawFound` or `?step=5`. A name no step has is left alone.
    const named = this.state.rules.quest.findIndex((s) => s.id === startStep);
    if (startStep !== null && (/^\d+$/.test(startStep) || named >= 0)) {
      jumpToStep(this.state, named >= 0 ? named : Number(startStep));
    }
    if (params.has('noEnemies')) removeEnemies(this.state);
    this.view = new WorldView(this.state, stage.renderer, stage.look, stage.labels, stage.fade, stage.project, setup.levelMarks ?? noMarks);
    const { send } = stage;
    // 1 heals, 2 and space attack, 3 onwards use the skills in order, and Q swaps weapons.
    bindKeys({
      q: () => send({ type: 'swapWeapon' }),
      '1': () => send({ type: 'heal' }),
      '2': () => send({ type: 'attackNearest' }),
      ' ': () => send({ type: 'attackNearest' }),
      ...Object.fromEntries(content.hero.skills.map((_, slot) => [String(slot + 3), () => send({ type: 'useSkill', slot })])),
    });
  }

  listen(hooks: GameHooks): void {
    this.hooks = hooks;
  }

  start(): void {
    this.hooks?.onStart?.();
  }

  step(commands: Command[], held: Vec2 | null, dt: number): SimEvent[] {
    return step(this.state, { commands, held }, dt);
  }

  react(events: SimEvent[]): void {
    this.view.react(events);
    this.hooks?.react(events);
  }

  draw(alpha: number, frameSeconds: number, stepSeconds: number): void {
    this.view.draw(alpha, frameSeconds, stepSeconds);
    this.hooks?.draw?.(alpha, frameSeconds);
  }

  afterFrame(): void {
    this.hooks?.update(this.state);
  }

  showLevel(): void {
    this.view.showCurrentLevel();
  }

  level(): Level {
    return currentLevel(this.state).level;
  }

  viewer(alpha: number, out: Vec2): Vec2 {
    const { hero } = this.state;
    out.x = lerp(hero.prevX, hero.x, alpha);
    out.y = lerp(hero.prevY, hero.y, alpha);
    return out;
  }

  tap(x: number, y: number): Command | null {
    const command = this.commandForTap(x, y);
    this.holdWalks = command?.type === 'walk';
    return command;
  }

  held(screen: Vec2 | null): Vec2 | null {
    if (!screen || !this.holdWalks) return null;
    const picked = this.stage.renderer.pick(screen.x, screen.y);
    if (!picked || ('structure' in picked && this.buildingsEnterOnTap)) return null;
    return picked.ground;
  }

  debugNote(): string {
    return `${currentLevel(this.state).enemies.filter((e) => !e.dead).length} enemies`;
  }

  /** While the rules move between levels taps do nothing, and once the hero has fallen any tap rises again. */
  private commandForTap(x: number, y: number): Command | null {
    const { state, view } = this;
    if (state.transition) return null;
    if (state.hero.dead) return { type: 'respawn' };
    if (this.hooks?.onWorldTap?.() === false) return null;
    const command = tapCommand(state, this.stage.renderer, (kind) => view.scaleOf(kind), x, y, (id) => view.sight.of(id) > 0.5, this.buildingsEnterOnTap);
    return command && this.hooks?.commandForTap ? this.hooks.commandForTap(command) : command;
  }
}
