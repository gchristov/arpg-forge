import { lerp, type Vec2 } from '../../../engine/core/math';
import type { GameContent } from '../rules/content';
import { createGameState } from '../rules/setup';
import { currentLevel, type Command, type GameState, type SimEvent } from '../rules/state';
import { basicAttackSettings, swingReady, swingUnderWay } from '../extensions/basic-attack';
import { unrecalledStep } from '../step';
import type { Level } from '../rules/level';
import type { Play, Stage } from '../../../engine/game/game';
import { attackAgain, Controls, groundDirection } from './controls';
import { easeTowards } from './ease-towards';
import { chestTapCommand, tapCommand } from './tap-command';
import { WorldView } from './world-view';
import { unrecalledLook } from '../art/look';

/** What the game does on top of what its play shows: sounds, text and its HUD. */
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
}

/** U-7's hips bone, which its fighting clips carry its body by. */
const HIPS = 'pelvis';
/** How long the view takes to go over to following U-7's hips as a swing starts, and back as it ends, in seconds. */
const HIPS_EASE_SECONDS = 0.15;

/**
 * Unrecalled's play: its rules, drawn by its `WorldView`, played by the `Controls` of the input used last. With a mouse
 * and keys, clicks on the ground walk and on machines attack, and WASD walk as the stick does; on touch, the stick walks
 * and the buttons fight, and taps only open chests.
 */
export class UnrecalledPlay implements Play<Command, SimEvent, GameHooks> {
  readonly state: GameState;
  readonly view: WorldView;
  private hooks: GameHooks | null = null;
  /** Holding the pointer keeps walking only when the press started a walk. */
  private holdWalks = false;
  /** The machine a held click is on, which swings at it again each time U-7 can, as holding attack does. */
  private holdAttacksOn: number | null = null;
  readonly controls: Controls;
  private readonly steer: Vec2 = { x: 0, y: 0 };
  private readonly east: Vec2 = { x: 0, y: 0 };
  private readonly south: Vec2 = { x: 0, y: 0 };
  private readonly at: Vec2 = { x: 0, y: 0 };
  private readonly push: Vec2 = { x: 0, y: 0 };
  private readonly body = { x: 0, y: 0, h: 0 };
  /** How much of the way from where the rules stand U-7 to its hips the view is, from 0 to 1. */
  private followsHips = 0;

  constructor(private readonly stage: Stage<Command>, content: GameContent) {
    this.state = createGameState(content, (Math.random() * 2 ** 32) >>> 0);
    this.view = new WorldView(this.state, stage.renderer, unrecalledLook, stage.labels, stage.project);
    this.controls = new Controls(stage);
  }

  listen(hooks: GameHooks): void {
    this.hooks = hooks;
  }

  start(): void {
    this.hooks?.onStart?.();
  }

  beforeFrame(): void {
    this.controls.readPad(this.state.hero.dead);
  }

  step(commands: Command[], held: Vec2 | null, dt: number): SimEvent[] {
    if (this.controls.attacking && attackAgain(this.state)) commands.push({ type: 'attackNearest' });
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
    return this.stage.renderer.pick(screen.x, screen.y)?.ground ?? null;
  }

  debugNote(): string {
    return `${currentLevel(this.state).enemies.filter((e) => !e.dead).length} enemies`;
  }

  /**
   * The ground direction the on-screen stick, or else the pad's stick, or else the movement keys, steer U-7, or null.
   * Holding attack stands U-7 to fight, unless it swings its basic attack, which steering aims.
   */
  private steered(): Vec2 | null {
    const { controls } = this;
    const { stick } = controls;
    const push = stick.active ? this.push : (controls.padPushOf(this.push) ?? controls.keysPushOf(this.push));
    if (!push) return null;
    if (stick.active) {
      push.x = stick.x;
      push.y = stick.y;
    }
    if (controls.attacking && basicAttackSettings(this.state) === null) return null;
    return this.groundWay(push, this.steer);
  }

  /**
   * The point on the ground a push on screen (as a stick's, `x` right and `y` down, up to 1 long) aims at from U-7, as
   * far as the push's share of `reach` tiles. Writes into `out`.
   */
  aimPoint(push: Vec2, reach: number, out: Vec2): Vec2 {
    const { hero } = this.state;
    const way = this.groundWay(push, out);
    out.x = hero.x + way.x * reach;
    out.y = hero.y + way.y * reach;
    return out;
  }

  /** The way on the ground, as long as the push, that a push on screen points from U-7. Writes into `out`. */
  private groundWay(push: Vec2, out: Vec2): Vec2 {
    const { renderer } = this.stage;
    const { hero } = this.state;
    const at = renderer.screenPosition(hero.x, hero.y, 0, this.at);
    const east = renderer.screenPosition(hero.x + 1, hero.y, 0, this.east);
    const south = renderer.screenPosition(hero.x, hero.y + 1, 0, this.south);
    east.x -= at.x;
    east.y -= at.y;
    south.x -= at.x;
    south.y -= at.y;
    return groundDirection(push.x, push.y, east, south, out);
  }

  /** The point on the ground under a point on screen, or null off the level. */
  groundAt(screenX: number, screenY: number): Vec2 | null {
    return this.stage.renderer.pick(screenX, screenY)?.ground ?? null;
  }

  /** Once the hero has fallen any tap gets it back up. */
  private commandForTap(x: number, y: number): Command | null {
    const { state, view } = this;
    if (state.hero.dead) return { type: 'respawn' };
    if (this.controls.scheme === 'touch') return chestTapCommand(state, this.stage.renderer, x, y);
    return tapCommand(state, this.stage.renderer, (kind) => view.scaleOf(kind), x, y);
  }
}
