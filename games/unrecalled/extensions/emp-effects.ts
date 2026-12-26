import { dist } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { WorldView } from '../play/world-view';
import { currentLevel, type SimEvent } from '../rules/state';
import { PALM_BLAST_SIGNALS } from './palm-blast';

/**
 * How the palm blast's EMP looks as it bursts, for the look only, in tiles and seconds, all in its `colour`:
 *
 * - `dome`: as it bursts, a dome of energy as wide as the burst reaches, lasting `seconds` at `brightness`, lit through
 *   the light map at `light`, with `bolts` branching bolts up and out from its middle and `sparks` arcs spitting out
 *   along the ground at its foot, each a whole number between its two, and each machine it reaches struck from the
 *   middle.
 * - `stun`: a machine the burst stunned flickers, flashing `flicker` light `hz` times a second, and crackles with
 *   `arcs` short arcs a second over its body, `arcLength` long, while it's stunned.
 */
export interface EmpLook {
  colour: number;
  dome: { seconds: number; brightness: number; light: number; bolts: [number, number]; sparks: [number, number] };
  stun: { flicker: number; hz: number; arcs: number; arcLength: number };
}

/** The burst's bolts start this high, and strike a machine's body this high for its size. */
const BURST_HEIGHT = 0.6;
const BODY_HEIGHT = 0.5;
/** A machine's flicker flashes for this share of each beat. */
const FLICKER_ON = 0.5;

/**
 * The palm blast's EMP bursting (`palm-blast.ts`): its dome of energy and lightning, and each machine it stunned
 * flickering and crackling while the stun lasts. Its light goes through the light map. The cast and the bolt are
 * `PalmEffects`'.
 */
export class EmpEffects {
  private readonly bursts: Array<{ x: number; y: number; radius: number; age: number }> = [];
  /** The machines the burst stunned, by id, kept while they're stunned. */
  private readonly stunned = new Set<number>();
  private time = 0;

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state'> & {
      play: { view: Pick<WorldView, 'lightning' | 'branching' | 'domes' | 'flash' | 'scaleOf'> };
    },
    private readonly look: EmpLook,
  ) {}

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if (e.name === PALM_BLAST_SIGNALS.burst) this.burst(e.x, e.y, e.radius ?? 1, events);
    }
  }

  draw(frameSeconds: number): void {
    this.time += frameSeconds;
    this.drawBursts(frameSeconds);
    this.drawStunned(frameSeconds);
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
