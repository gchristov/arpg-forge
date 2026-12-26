import { dist, lerp } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import { CannonShapes, type CannonLook } from '../effects/cannon-shapes';
import type { ArmPoint } from '../effects/fist-glow';
import { GlowPoints } from '../effects/glow-points';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { WorldView } from '../play/world-view';
import { currentLevel, type SimEvent } from '../rules/state';
import { cannonOnShoulder, type CannonMount, type CannonPose } from './cannon-pose';
import { EMP_SIGNALS, empMissiles } from './emp-cannon';
import { wears } from './parts';

/**
 * How the EMP looks, for the look only, in tiles and seconds, all in its `colour`:
 *
 * - `cannon` and `mount`: the cannon itself (`effects/cannon-shapes.ts`), worn on U-7's left shoulder as `mount` says.
 * - `muzzle`: as it fires, a glow `size` across at the muzzle and `sparks` thrown out along its aim, lasting `seconds`,
 *   lighting the floor `light` round.
 * - `missile`: a glowing round `size` across, flying from the muzzle down to `height` over where it bursts, with a
 *   trail of `trail` fading glows `spacing` apart behind it, lighting the floor `light.radius` round at
 *   `light.intensity`.
 * - `dome`: as it bursts, a dome of energy as wide as the burst reaches, lasting `seconds` at `brightness`, lit through
 *   the light map at `light`, with `bolts` branching bolts up and out from its middle and `sparks` arcs spitting out
 *   along the ground at its foot, each a whole number between its two, and each machine it reaches struck from the
 *   middle.
 * - `stun`: a machine the burst stunned flickers, flashing `flicker` light `hz` times a second, and crackles with
 *   `arcs` short arcs a second over its body, `arcLength` long, while it's stunned.
 */
export interface EmpLook {
  colour: number;
  cannon: CannonLook;
  mount: CannonMount;
  muzzle: { size: number; seconds: number; sparks: number; light: number };
  missile: { size: number; height: number; trail: number; spacing: number; light: { radius: number; intensity: number } };
  dome: { seconds: number; brightness: number; light: number; bolts: [number, number]; sparks: [number, number] };
  stun: { flicker: number; hz: number; arcs: number; arcLength: number };
}

/** The shoulders the cannon sits on and across, by their bones' names: the left, away from the blade's right arm. */
const SHOULDER = 'upperarm_l';
const OTHER_SHOULDER = 'upperarm_r';
/** The burst's bolts start this high, and strike a machine's body this high for its size. */
const BURST_HEIGHT = 0.6;
const BODY_HEIGHT = 0.5;
/** The most glows drawn at once: each missile's and its trail's, and the muzzle's. */
const GLOWS = 48;
/** A machine's flicker flashes for this share of each beat. */
const FLICKER_ON = 0.5;

/** Where a missile's look starts, against where the rules start it, and how far it had to fly. */
interface Launch {
  x: number;
  y: number;
  h: number;
  distance: number;
}

/**
 * The EMP cannon's look (`emp-cannon.ts`): the cannon on U-7's left shoulder while it's worn; as it fires, a flash and
 * sparks at its muzzle; its missile, a glowing round with a short trail, flying from the muzzle down onto where it
 * bursts; the burst, the dome of energy and lightning of the EMP; and each machine it stunned flickering and crackling
 * while the stun lasts. Its light goes through the light map.
 */
export class EmpEffects {
  private readonly worn: CannonShapes;
  private readonly glows: GlowPoints;
  private readonly sparks: Sparks;
  private readonly shoulder: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly other: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly pose: CannonPose = { x: 0, y: 0, h: 0, dirX: 0, dirY: 0 };
  private readonly muzzleAt: ArmPoint = { x: 0, y: 0, h: 0 };
  private cannonShown = false;
  private muzzleLeft = 0;
  private readonly launches = new Map<number, Launch>();
  private readonly bursts: Array<{ x: number; y: number; radius: number; age: number }> = [];
  /** The machines the burst stunned, by id, kept while they're stunned. */
  private readonly stunned = new Set<number>();
  private time = 0;

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state'> & {
      play: { view: Pick<WorldView, 'lightning' | 'branching' | 'domes' | 'flash' | 'scaleOf'> };
    },
    private readonly look: EmpLook,
  ) {
    const { renderer } = game;
    this.worn = new CannonShapes(renderer, 1, look.cannon);
    this.glows = new GlowPoints(renderer, look.colour, GLOWS);
    this.sparks = new Sparks(renderer);
    renderer.animate({
      update: (_, frameSeconds) => this.sparks.update(frameSeconds),
      setAllVisible: (visible) => this.worn.setAllVisible(visible),
    });
  }

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if (e.name === EMP_SIGNALS.fired) this.fired(e.dirX ?? 0, e.dirY ?? 0);
      if (e.name === EMP_SIGNALS.burst) this.burst(e.x, e.y, e.radius ?? 1, events);
    }
  }

  /** Each frame, `alpha` of the way from the previous step to the latest. */
  draw(alpha: number, frameSeconds: number): void {
    this.time += frameSeconds;
    this.glows.begin();
    this.drawCannon();
    this.drawMuzzle(frameSeconds);
    this.drawMissiles(alpha);
    this.drawBursts(frameSeconds);
    this.drawStunned(frameSeconds);
    this.glows.end();
  }

  private drawCannon(): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    const id = String(hero.id);
    const { look, pose } = this;
    this.cannonShown = wears(state, 'empCannon')
      && renderer.actorBone(id, SHOULDER, this.shoulder) && renderer.actorBone(id, OTHER_SHOULDER, this.other);
    if (!this.cannonShown) {
      this.worn.hideFrom(0);
      return;
    }
    cannonOnShoulder(this.shoulder, this.other, hero.facingX, hero.facingY, look.mount, pose);
    const flare = 1 + (this.muzzleLeft > 0 ? (this.muzzleLeft / look.muzzle.seconds) * 3 : 0);
    this.worn.show(0, pose.x, pose.y, pose.h, pose.dirX, pose.dirY, 0, 1, look.cannon, flare);
    this.muzzleAt.x = pose.x + pose.dirX * look.cannon.length;
    this.muzzleAt.y = pose.y + pose.dirY * look.cannon.length;
    this.muzzleAt.h = pose.h;
  }

  private fired(dirX: number, dirY: number): void {
    const { look } = this;
    this.muzzleLeft = look.muzzle.seconds;
    if (!this.cannonShown) return;
    const { x, y, h } = this.muzzleAt;
    this.sparks.burst(x, y, h, dirX, dirY, look.muzzle.sparks, look.colour, 0.5);
  }

  private drawMuzzle(frameSeconds: number): void {
    if (this.muzzleLeft <= 0) return;
    this.muzzleLeft = Math.max(0, this.muzzleLeft - frameSeconds);
    if (!this.cannonShown) return;
    const { look, muzzleAt } = this;
    const share = this.muzzleLeft / look.muzzle.seconds;
    this.glows.add(muzzleAt.x, muzzleAt.y, muzzleAt.h, look.muzzle.size * (0.6 + 0.4 * share), 2 * share);
    this.game.renderer.glow(muzzleAt.x, muzzleAt.y, look.muzzle.light, look.colour, 1.5 * share);
  }

  /**
   * Each missile from where it left the muzzle down onto where it bursts: the rules fly it from U-7's middle, so its
   * look starts at the muzzle and closes in on the rules' path as it flies.
   */
  private drawMissiles(alpha: number): void {
    const { state, renderer } = this.game;
    const { look, launches } = this;
    const { missile } = look;
    for (const id of launches.keys()) if (!empMissiles(state).some((m) => m.id === id)) launches.delete(id);
    for (const m of empMissiles(state)) {
      if (m.levelId !== state.levelId) continue;
      let launch = launches.get(m.id);
      if (!launch) {
        const from = this.cannonShown ? this.muzzleAt : { x: m.prevX, y: m.prevY, h: missile.height };
        launch = { x: from.x - m.prevX, y: from.y - m.prevY, h: from.h, distance: dist(m.prevX, m.prevY, m.toX, m.toY) };
        launches.set(m.id, launch);
      }
      const x = lerp(m.prevX, m.x, alpha);
      const y = lerp(m.prevY, m.y, alpha);
      const left = launch.distance > 0 ? Math.min(1, dist(x, y, m.toX, m.toY) / launch.distance) : 0;
      const drawnX = x + launch.x * left;
      const drawnY = y + launch.y * left;
      const h = missile.height + (launch.h - missile.height) * left;
      const way = dist(m.prevX, m.prevY, m.x, m.y) || 1;
      const backX = (m.prevX - m.x) / way;
      const backY = (m.prevY - m.y) / way;
      this.glows.add(drawnX, drawnY, h, missile.size, 1.6);
      for (let k = 1; k <= missile.trail; k++) {
        const fade = 1 - k / (missile.trail + 1);
        this.glows.add(drawnX + backX * missile.spacing * k, drawnY + backY * missile.spacing * k, h, missile.size * (0.4 + 0.5 * fade), fade);
      }
      renderer.glow(drawnX, drawnY, missile.light.radius, look.colour, missile.light.intensity);
    }
  }

  /** The EMP going off: its dome, its bolts and the arcs at its foot, and each machine it reaches struck and stunned. */
  private burst(x: number, y: number, radius: number, events: SimEvent[]): void {
    const { look } = this;
    const { view } = this.game.play;
    const { colour, dome } = look;
    view.domes.show(x, y, radius, colour, dome.seconds, dome.brightness);
    this.bursts.push({ x, y, radius, age: 0 });
    const hits: Array<{ x: number; y: number; h: number }> = [];
    for (const e of currentLevel(this.game.state).enemies) {
      if (e.dead || dist(x, y, e.x, e.y) - e.r > radius) continue;
      this.stunned.add(e.id);
      hits.push({ x: e.x, y: e.y, h: BODY_HEIGHT * view.scaleOf(e.kind) });
    }
    // A machine the burst killed falls this step and is no longer standing; its blow still lands.
    for (const hit of events) {
      if (hit.type === 'EnemyKilled' && dist(x, y, hit.x, hit.y) <= radius + 1) hits.push({ x: hit.x, y: hit.y, h: BODY_HEIGHT });
    }
    const { lightning, branching } = view;
    for (const hit of hits) {
      const strikes = 1 + Math.floor(Math.random() * 2);
      for (let k = 0; k < strikes; k++) {
        lightning.strike(x, y, BURST_HEIGHT, hit.x, hit.y, hit.h, colour, 0.12 + Math.random() * 0.12, k * (0.06 + Math.random() * 0.08));
      }
    }
    for (let k = 1; k < hits.length; k++) {
      const a = hits[k - 1]!;
      const b = hits[k]!;
      if (Math.random() < 0.4) lightning.strike(a.x, a.y, a.h, b.x, b.y, b.h, colour, 0.15 + Math.random() * 0.1, 0.05 + Math.random() * 0.15);
    }
    const bounds = { x, y, h: BURST_HEIGHT, radius };
    for (let k = between(dome.bolts); k > 0; k--) {
      // Up and out from the middle of the burst, at any angle around it.
      const around = Math.random() * Math.PI * 2;
      const up = 0.15 + Math.random() * 0.9;
      branching.branch(bounds, x, y, BURST_HEIGHT, Math.cos(around) * Math.cos(up), Math.sin(around) * Math.cos(up), Math.sin(up),
        radius * (0.55 + Math.random() * 0.35), 1, Math.random() * 0.12, colour);
    }
    for (let k = between(dome.sparks); k > 0; k--) {
      const around = Math.random() * Math.PI * 2;
      const from = radius * 0.9;
      const to = radius * (1.2 + Math.random() * 0.4);
      const h = 0.05 + Math.random() * 0.25;
      lightning.strike(x + Math.cos(around) * from, y + Math.sin(around) * from, h, x + Math.cos(around) * to, y + Math.sin(around) * to, h * 0.5,
        colour, 0.08 + Math.random() * 0.08, Math.random() * dome.seconds * 0.6, 0.5);
    }
  }

  /** Each burst's light on the floor, bright as it goes off and fading with its dome. */
  private drawBursts(frameSeconds: number): void {
    const { look } = this;
    for (let k = this.bursts.length - 1; k >= 0; k--) {
      const b = this.bursts[k]!;
      b.age += frameSeconds;
      if (b.age >= look.dome.seconds) {
        this.bursts.splice(k, 1);
        continue;
      }
      const left = 1 - b.age / look.dome.seconds;
      this.game.renderer.glow(b.x, b.y, b.radius * 1.6, look.colour, look.dome.light * left * left);
    }
  }

  /** Each machine the burst stunned, while it's stunned: flickering, and crackling with short arcs over its body. */
  private drawStunned(frameSeconds: number): void {
    const { state, play } = this.game;
    const { view } = play;
    const { stun, colour } = this.look;
    const on = (this.time * stun.hz) % 1 < FLICKER_ON;
    for (const id of this.stunned) {
      const e = currentLevel(state).enemies.find((m) => m.id === id);
      if (!e || e.dead || e.stunnedFor <= 0) {
        this.stunned.delete(id);
        continue;
      }
      if (on) view.flash(id, stun.flicker, 1 / stun.hz / 2);
      const height = BODY_HEIGHT * view.scaleOf(e.kind) * 2;
      if (Math.random() < stun.arcs * frameSeconds) {
        const around = Math.random() * Math.PI * 2;
        const h = height * (0.2 + Math.random() * 0.6);
        const fromX = e.x + Math.cos(around) * e.r;
        const fromY = e.y + Math.sin(around) * e.r;
        const turn = around + (Math.random() - 0.5) * 2;
        view.lightning.strike(fromX, fromY, h, e.x + Math.cos(turn) * e.r, e.y + Math.sin(turn) * e.r, h + (Math.random() - 0.3) * stun.arcLength,
          colour, 0.06 + Math.random() * 0.06, 0, 0.5);
      }
    }
  }
}

/** A whole number from `range[0]` to `range[1]`. */
const between = (range: readonly [number, number]): number => range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1));
