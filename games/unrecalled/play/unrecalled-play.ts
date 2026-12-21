import { lerp, type Vec2 } from '../../../engine/core/math';
import type { GameContent } from '../rules/content';
import { createGameState } from '../rules/setup';
import { jumpToStep, removeEnemies } from '../rules/shortcuts';
import { currentLevel, type Command, type GameState, type SimEvent } from '../rules/state';
import { alarmSounding } from '../extensions/calm-machines';
import { basicAttackSettings, swingReady, swingUnderWay } from '../extensions/basic-attack';
import { unrecalledStep } from '../step';
import { ScreenFade } from '../../../engine/ui/fade';
import type { Level } from '../rules/level';
import type { Play, Stage } from '../../../engine/game/game';
import { attackAgain, Controls, groundDirection } from './controls';
import { easeTowards } from './ease-towards';
import { interactionTapCommand, tapCommand } from './tap-command';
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
   * Called when a tap on the world is about to become a command, or the stick starts a push, for example to close a
   * dialogue. Returning false drops the tap or the push, for example while something is open that only its own button
   * closes.
   */
  onWorldTap?(): boolean | void;
  /** Called with the command a tap on the world became, for the game to send its own instead, such as a move on a tapped enemy. Not on touch, where taps only talk, read and open. */
  commandForTap?(command: Command): Command;
}

/** U-7's hips bone, which its fighting clips carry its body by. */
const HIPS = 'pelvis';
/** How long the view takes to go over to following U-7's hips as a swing starts, and back as it ends, in seconds. */
const HIPS_EASE_SECONDS = 0.15;

/**
 * Unrecalled's play: its rules, drawn by its `WorldView`, played by the `Controls` of the input used last. With a mouse
 * and keys, clicks on the ground walk and on machines attack, and WASD walk as the stick does; on touch, the stick walks
 * and the buttons fight, and taps only talk to people, read things and open chests.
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
  /** The machine a held click is on, which swings at it again each time U-7 can, as holding attack does. */
  private holdAttacksOn: number | null = null;
  /** Close up, a building fills much of the screen, so a tap on it is more often meant as a walk past it. */
  private readonly buildingsEnterOnTap = false;
  readonly controls: Controls;
  /**
   * Whether the stick's current push steers U-7: not when it started while something open had to be closed first.
   * Null until a push starts.
   */
  private steers: boolean | null = null;
  private readonly steer: Vec2 = { x: 0, y: 0 };
  private readonly east: Vec2 = { x: 0, y: 0 };
  private readonly south: Vec2 = { x: 0, y: 0 };
  private readonly at: Vec2 = { x: 0, y: 0 };
  private readonly push: Vec2 = { x: 0, y: 0 };
  private readonly body = { x: 0, y: 0, h: 0 };
  /** How much of the way from where the rules stand U-7 to its hips the view is, from 0 to 1. */
  private followsHips = 0;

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
    this.controls = new Controls(stage, this.state);
  }

  listen(hooks: GameHooks): void {
    this.hooks = hooks;
  }

  start(): void {
    this.hooks?.onStart?.();
  }

  step(commands: Command[], held: Vec2 | null, dt: number): SimEvent[] {
    if (this.controls.attackHeld && attackAgain(this.state)) commands.push({ type: 'attackNearest' });
    else if (this.holdAttacksOn !== null && this.state.hero.targetId === null && swingReady(this.state)) {
      commands.push({ type: 'attack', enemyId: this.holdAttacksOn });
    }
    return unrecalledStep(this.state, { commands, held, steer: this.steered() }, dt);
  }

  react(events: SimEvent[]): void {
    this.view.react(events);
    this.hooks?.react(events);
  }

  draw(alpha: number, frameSeconds: number, stepSeconds: number): void {
    const swinging = swingUnderWay(this.state) !== null ? 1 : 0;
    this.followsHips = easeTowards(this.followsHips, swinging, frameSeconds, HIPS_EASE_SECONDS);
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

  /**
   * Where U-7's body is, for the camera and the light it carries: where the rules stand it, but its hips as drawn while
   * it swings, since a fighting clip can carry its body away from there (the slam's leap). The view eases over to the
   * hips and back, so it doesn't jump as a swing starts or ends, and walking and standing don't sway it.
   */
  viewer(alpha: number, out: Vec2): Vec2 {
    const { hero } = this.state;
    out.x = lerp(hero.prevX, hero.x, alpha);
    out.y = lerp(hero.prevY, hero.y, alpha);
    if (this.followsHips > 0 && this.stage.renderer.actorBone(String(hero.id), HIPS, this.body)) {
      out.x = lerp(out.x, this.body.x, this.followsHips);
      out.y = lerp(out.y, this.body.y, this.followsHips);
    }
    return out;
  }

  tap(x: number, y: number): Command | null {
    const command = this.commandForTap(x, y);
    this.holdWalks = command?.type === 'walk';
    this.holdAttacksOn = command?.type === 'attack' ? command.enemyId : null;
    return command;
  }

  held(screen: Vec2 | null): Vec2 | null {
    if (!screen) this.holdAttacksOn = null;
    if (!screen || !this.holdWalks) return null;
    const picked = this.stage.renderer.pick(screen.x, screen.y);
    if (!picked || ('structure' in picked && this.buildingsEnterOnTap)) return null;
    return picked.ground;
  }

  debugNote(): string {
    return `${currentLevel(this.state).enemies.filter((e) => !e.dead).length} enemies`;
  }

  /**
   * The ground direction the stick, or else the movement keys, steer U-7, or null. A push that starts while something
   * open must be closed by its own button, as for a tap, doesn't steer until it's let go; holding attack stands U-7 to
   * fight, unless it swings its basic attack, which steering aims.
   */
  private steered(): Vec2 | null {
    const { controls } = this;
    const { stick } = controls;
    const push = stick.active ? this.push : controls.keysPushOf(this.push);
    if (!push) {
      this.steers = null;
      return null;
    }
    if (stick.active) {
      push.x = stick.x;
      push.y = stick.y;
    }
    this.steers ??= this.hooks?.onWorldTap?.() !== false;
    if (!this.steers || (controls.attackHeld && basicAttackSettings(this.state) === null)) return null;
    const { renderer } = this.stage;
    const { hero } = this.state;
    const at = renderer.screenPosition(hero.x, hero.y, 0, this.at);
    const east = renderer.screenPosition(hero.x + 1, hero.y, 0, this.east);
    const south = renderer.screenPosition(hero.x, hero.y + 1, 0, this.south);
    east.x -= at.x;
    east.y -= at.y;
    south.x -= at.x;
    south.y -= at.y;
    return groundDirection(push.x, push.y, east, south, this.steer);
  }

  /** While the rules move between levels taps do nothing, and once the hero has fallen any tap rises again. */
  private commandForTap(x: number, y: number): Command | null {
    const { state, view } = this;
    if (state.transition) return null;
    if (state.hero.dead) return { type: 'respawn' };
    if (this.hooks?.onWorldTap?.() === false) return null;
    if (this.controls.scheme === 'touch') return interactionTapCommand(state, this.stage.renderer, x, y);
    const command = tapCommand(state, this.stage.renderer, (kind) => view.scaleOf(kind), x, y, this.buildingsEnterOnTap);
    return command && this.hooks?.commandForTap ? this.hooks.commandForTap(command) : command;
  }
}
