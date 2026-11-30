import { lerp, type Vec2 } from '../../../engine/core/math';
import { bindKeys } from '../../../engine/input/keys';
import type { GameContent } from '../rules/content';
import { createGameState } from '../rules/setup';
import { jumpToStep, removeEnemies } from '../rules/shortcuts';
import { currentLevel, type Command, type GameState, type SimEvent } from '../rules/state';
import { alarmSounding } from '../extensions/calm-machines';
import { unrecalledStep } from '../step';
import { ScreenFade } from '../../../engine/ui/fade';
import type { Level } from '../rules/level';
import type { Play, Stage } from '../../../engine/game/game';
import { tapCommand } from './tap-command';
import { WorldView } from './world-view';
import { unrecalledLook } from '../art/look';

/** How long the screen takes to fade to black or back, moving between levels. */
const FADE_SECONDS = 0.3;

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

/**
 * Unrecalled's play: its rules, drawn by its `WorldView`, with taps on machines, people and things.
 *
 * `#<level id>` starts in that level, `?step=N` (or the step's name) at step N of the story and `?noEnemies` with no
 * enemies.
 */
export class UnrecalledPlay implements Play<Command, SimEvent, GameHooks> {
  readonly state: GameState;
  readonly view: WorldView;
  private hooks: GameHooks | null = null;
  /** Holding the pointer keeps walking only when the press started a walk. */
  private holdWalks = false;
  /** Close up, a building fills much of the screen, so a tap on it is more often meant as a walk past it. */
  private readonly buildingsEnterOnTap = false;

  constructor(private readonly stage: Stage<Command>, content: GameContent) {
    const fade = new ScreenFade(document.body, FADE_SECONDS, '#000');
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
    this.view = new WorldView(this.state, stage.renderer, unrecalledLook, stage.labels, fade, stage.project, stage.models,
      (state) => alarmSounding(state, state.levelId));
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
    return unrecalledStep(this.state, { commands, held }, dt);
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
    const command = tapCommand(state, this.stage.renderer, (kind) => view.scaleOf(kind), x, y, this.buildingsEnterOnTap);
    return command && this.hooks?.commandForTap ? this.hooks.commandForTap(command) : command;
  }
}
