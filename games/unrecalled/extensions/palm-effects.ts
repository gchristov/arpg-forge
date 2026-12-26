import { dist, lerp } from '../../../engine/core/math';
import { createRng, next } from '../../../engine/core/rng';
import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import { FistGlow, type ArmPoint } from '../effects/fist-glow';
import { GlowPoints } from '../effects/glow-points';
import { Sparks } from '../effects/sparks';
import type { GameState, SimEvent } from '../rules/state';
import { EMP_SIGNALS, empMissiles } from './emp-cannon';
import { ForkedLightning, type Stroke } from './forked-lightning';
import { fistGlowAt, type FistGlowAt, type HitLook } from './hit-looks';
import { HAND_CURRENT } from './link-effects';
import { PunchCharge, type PunchChargeLook } from './punch-charge';
import { chargeGlowColour } from './swing-effects';

/**
 * How the EMP's palm blast looks (`emp-cannon.ts`), for the look only, in tiles and seconds, in its `colour`:
 *
 * - `clip`: U-7's clip for the cast, played whole as it fires; `hand` and `elbow`, the bones of the casting arm.
 * - `drawIn`: while the palm charges, bolts of lightning reaching into it from the air round it, on the side away from
 *   U-7's body and within `spread` degrees of it, so the body never hides them, `reach` tiles off: few, thin and brief as
 *   the charge starts and more, thicker and longer as the bolt is about to leave, from the first to the second of
 *   `every` (seconds between bolts), `seconds` and `width`. The energy being drawn in.
 * - `release`: as the bolt leaves, a flash `flash` across at the palm itself, white-hot and fading over `seconds`, with `arcs` short arcs
 *   crawling `crawl` round it.
 * - `bolt`: the bolt, a glow `size` across flying from the palm down to `height` over where it bursts, trailing a
 *   crackling streak `trail` long, lighting the floor `light.radius` round at `light.intensity`.
 */
export interface PalmLook {
  colour: number;
  clip: string;
  hand: string;
  elbow: string;
  drawIn: { reach: [number, number]; spread: number; every: [number, number]; seconds: [number, number]; width: [number, number] };
  release: { flash: number; seconds: number; crawl: number; arcs: number };
  bolt: { size: number; height: number; trail: number; light: { radius: number; intensity: number } };
}

/** Where the palm is taken to be until U-7's model has loaded, in tiles up. */
const HAND_HEIGHT = 0.75;
/** The streak is laid afresh each frame, each stroke lasting this long, so it crackles. */
const STREAK_SECONDS = 0.03;
const STREAK_WIDTH = 0.6;
/** The most bolts drawn at once. */
const BOLTS = 4;

/**
 * How the palm charges until the bolt leaves it, as a jab's fist charges as it winds up: by the jab's hit look (`hit`),
 * U-7's charge look (`look`), crackling in the charge's `colour`.
 */
export interface PalmCharge {
  hit: HitLook;
  look: PunchChargeLook;
  colour: number;
}

/** Seeds the charge's own random numbers, apart from the rules' and the fists'. */
const CHARGE_SEED = 531;

/** Where a bolt's look starts, against where the rules start it, and how far it had to fly. */
interface Launch {
  x: number;
  y: number;
  h: number;
  distance: number;
}

/**
 * The EMP delivered as a palm blast: U-7 lifts its open hand and thrusts it out (`clip`), the palm charging until the
 * bolt leaves it, timed to the rules' wind-up, as a jab's fist charges (`punch-wind-up.ts`): glowing bigger, brighter
 * and whiter with a flicker, crackling with arcs and spitting sparks (`punch-charge.ts`), Link's current crawling over
 * it; as it leaves, a flash and arcs at the palm; and the bolt flying from the palm down onto where it bursts, trailing
 * a crackling streak, its light on the floor. The burst is the EMP's own (`emp-effects.ts`). Its light goes through
 * the light map.
 */
export class PalmEffects {
  private readonly fistGlow: FistGlow;
  private readonly charge: PunchCharge;
  private readonly glowColour: number;
  private readonly glow: FistGlowAt = { size: 0, brightness: 0, reach: 0, light: 0, white: 0 };
  private untilCurrent = 0;
  private untilDrawIn = 0;
  private readonly random = createRng(CHARGE_SEED + 1);
  private readonly heads: GlowPoints;
  private readonly lightning: ForkedLightning;
  private readonly hand: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly launches = new Map<number, Launch>();
  /** How long since the bolt left the palm, while its flash there still shows. */
  private released: number | null = null;
  /** The cast winding up: how long until the bolt leaves, and how long it has wound up. */
  private casting: { seconds: number; age: number } | null = null;

  constructor(
    private readonly game: { renderer: SceneRenderer; state: GameState },
    private readonly stroke: Stroke,
    private readonly look: PalmLook,
    private readonly charging: PalmCharge,
  ) {
    const { renderer } = game;
    this.fistGlow = new FistGlow(renderer);
    const sparks = new Sparks(renderer);
    renderer.animate({ update: (_, frameSeconds) => sparks.update(frameSeconds) });
    const random = createRng(CHARGE_SEED);
    const { colour } = charging;
    this.charge = new PunchCharge(game.state.hero.id, charging.look, {
      arc: (from, to, seconds, width) => stroke(from.x, from.y, from.h, to.x, to.y, to.h, colour, seconds, 0, width),
      sparks: (at, count) => sparks.burst(at.x, at.y, at.h, 1, 0, count, colour, Math.PI),
      // The charge goes into the bolt, so it never discharges or fizzles.
      bolt: () => {},
      fizzled: () => {},
    }, () => next(random));
    this.glowColour = chargeGlowColour(look.colour, colour);
    this.heads = new GlowPoints(renderer, look.colour, BOLTS);
    this.lightning = new ForkedLightning(stroke);
  }

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'Signal' && e.name === EMP_SIGNALS.fired && e.kind === 'palm') this.cast(e.seconds ?? 0);
    }
  }

  /** U-7 lifting its palm and thrusting it out, the bolt leaving it in `seconds`. */
  cast(seconds: number): void {
    const { look } = this;
    this.game.renderer.playActor(this.heroId(), 'attack', undefined, { clip: look.clip });
    this.casting = { seconds, age: 0 };
    this.charge.begin({ hand: look.hand, elbow: look.elbow, hit: 'punch' });
  }

  /** Each frame, `alpha` of the way from the previous step to the latest. */
  draw(alpha: number, frameSeconds: number): void {
    const found = this.findHand();
    this.drawCharge(frameSeconds, found);
    this.heads.begin();
    this.drawBolts(alpha, found);
    this.heads.end();
  }

  private heroId(): string {
    return String(this.game.state.hero.id);
  }

  /** Where the casting palm and its elbow are, as of the last frame drawn; whether U-7's model has them. */
  private findHand(): boolean {
    const { renderer, state } = this.game;
    const id = this.heroId();
    if (renderer.actorBone(id, this.look.hand, this.hand) && renderer.actorBone(id, this.look.elbow, this.elbow)) return true;
    this.hand.x = state.hero.x;
    this.hand.y = state.hero.y;
    this.hand.h = HAND_HEIGHT;
    return false;
  }

  /** The palm charging as the cast winds up, and flashing as the bolt leaves it. */
  private drawCharge(frameSeconds: number, found: boolean): void {
    const { casting, hand, elbow, look, charge } = this;
    if (!casting) {
      this.drawRelease(frameSeconds);
      return;
    }
    casting.age += frameSeconds;
    if (casting.age >= casting.seconds) {
      this.casting = null;
      charge.end();
      this.released = 0;
      const { release } = look;
      this.lightning.crawl(hand, release.crawl, look.colour, release.seconds * 1.5, release.arcs);
      this.drawRelease(0);
      return;
    }
    if (!found) return;
    const k = casting.age / casting.seconds;
    charge.crackle(frameSeconds, k, hand, elbow);
    this.crawlCurrent(frameSeconds);
    this.drawIn(frameSeconds, k);
    const flicker = charge.flicker(frameSeconds);
    const glow = fistGlowAt(this.charging.hit, k, this.charging.look.fistGlow * flicker, flicker, this.glow);
    this.fistGlow.show(hand, elbow, glow.size, glow.brightness, this.glowColour, glow.white, glow.reach, glow.light);
  }

  /** The flash at the palm as the bolt leaves it, white-hot and fading. */
  private drawRelease(frameSeconds: number): void {
    if (this.released === null) {
      this.fistGlow.hide();
      return;
    }
    this.released += frameSeconds;
    const { release, colour } = this.look;
    const left = 1 - this.released / release.seconds;
    if (left <= 0) {
      this.released = null;
      this.fistGlow.hide();
      return;
    }
    this.fistGlow.show(this.hand, this.elbow, release.flash * left, 2 * left, colour, 0.7, release.flash * 3, 2 * left);
  }

  /** Lightning reaching into the palm from the air round it, more and more often as the charge builds. */
  private drawIn(frameSeconds: number, k: number): void {
    this.untilDrawIn -= frameSeconds;
    if (this.untilDrawIn > 0) return;
    const { drawIn, colour } = this.look;
    const build = k * k;
    this.untilDrawIn = lerp(drawIn.every[0], drawIn.every[1], build);
    const { hand } = this;
    const { hero } = this.game.state;
    // Out from the body through the hand, turned up to `spread` either way.
    const away = Math.atan2(hand.y - hero.y, hand.x - hero.x);
    const angle = away + (next(this.random) * 2 - 1) * (drawIn.spread * Math.PI) / 180;
    const reach = lerp(drawIn.reach[0], drawIn.reach[1], next(this.random));
    const rise = next(this.random) * 0.8 * reach;
    const from = { x: hand.x + Math.cos(angle) * reach, y: hand.y + Math.sin(angle) * reach, h: hand.h + rise };
    this.lightning.bolt(from, hand, colour, lerp(drawIn.seconds[0], drawIn.seconds[1], build), lerp(drawIn.width[0], drawIn.width[1], build));
  }

  /** Link's little current crawling over the palm while it charges, in U-7's core colour. */
  private crawlCurrent(frameSeconds: number): void {
    this.untilCurrent -= frameSeconds;
    if (this.untilCurrent > 0) return;
    this.untilCurrent = HAND_CURRENT.seconds;
    this.lightning.crawl(this.hand, HAND_CURRENT.radius, this.look.colour, HAND_CURRENT.seconds * 1.4, HAND_CURRENT.strokes);
  }

  /**
   * Each bolt from where it left the palm down onto where it bursts: the rules fly it from U-7's middle, so its look
   * starts at the palm and closes in on the rules' path as it flies, trailing its streak.
   */
  private drawBolts(alpha: number, found: boolean): void {
    const { state, renderer } = this.game;
    const { look, launches, hand } = this;
    const { bolt } = look;
    for (const id of launches.keys()) if (!empMissiles(state).some((m) => m.id === id)) launches.delete(id);
    for (const m of empMissiles(state)) {
      if (m.delivery !== 'palm' || m.waitFor > 0 || m.levelId !== state.levelId) continue;
      let launch = launches.get(m.id);
      if (!launch) {
        const from = found ? hand : { x: m.prevX, y: m.prevY, h: bolt.height };
        launch = { x: from.x - m.prevX, y: from.y - m.prevY, h: from.h, distance: dist(m.prevX, m.prevY, m.toX, m.toY) };
        launches.set(m.id, launch);
      }
      const x = lerp(m.prevX, m.x, alpha);
      const y = lerp(m.prevY, m.y, alpha);
      const left = launch.distance > 0 ? Math.min(1, dist(x, y, m.toX, m.toY) / launch.distance) : 0;
      const drawnX = x + launch.x * left;
      const drawnY = y + launch.y * left;
      const h = bolt.height + (launch.h - bolt.height) * left;
      const way = dist(m.x, m.y, m.toX, m.toY) || 1;
      const tailX = drawnX - ((m.toX - m.x) / way) * bolt.trail;
      const tailY = drawnY - ((m.toY - m.y) / way) * bolt.trail;
      this.heads.add(drawnX, drawnY, h, bolt.size, 1.6);
      this.stroke(drawnX, drawnY, h, tailX, tailY, h, look.colour, STREAK_SECONDS, 0, STREAK_WIDTH);
      renderer.glow(drawnX, drawnY, bolt.light.radius, look.colour, bolt.light.intensity);
    }
  }
}
