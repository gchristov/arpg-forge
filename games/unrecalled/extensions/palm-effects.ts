import { dist, lerp } from '../../../engine/core/math';
import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import { FistGlow, type ArmPoint } from '../effects/fist-glow';
import { GlowPoints } from '../effects/glow-points';
import type { GameState, SimEvent } from '../rules/state';
import { EMP_SIGNALS, empMissiles } from './emp-cannon';
import { ForkedLightning, type Stroke } from './forked-lightning';

/**
 * How the EMP's palm blast looks (`emp-cannon.ts`), for the look only, in tiles and seconds, in its `colour`:
 *
 * - `clip`: U-7's clip for the cast, played whole as it fires; `hand` and `elbow`, the bones of the casting arm.
 * - `charge`: until the bolt leaves, the palm glows from `size[0]` to `size[1]` across and `brightness[0]` to
 *   `brightness[1]`, turning `whiteness` of the way to white, lighting the floor `light` round.
 * - `release`: as the bolt leaves, a flash `flash` across at the palm lasting `seconds`, with `arcs` short arcs
 *   crawling `crawl` round it.
 * - `bolt`: the bolt, a glow `size` across flying from the palm down to `height` over where it bursts, trailing a
 *   crackling streak `trail` long, lighting the floor `light.radius` round at `light.intensity`.
 */
export interface PalmLook {
  colour: number;
  clip: string;
  hand: string;
  elbow: string;
  charge: { size: [number, number]; brightness: [number, number]; whiteness: number; light: number };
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

/** Where a bolt's look starts, against where the rules start it, and how far it had to fly. */
interface Launch {
  x: number;
  y: number;
  h: number;
  distance: number;
}

/**
 * The EMP delivered as a palm blast: U-7 thrusts its palm out (`clip`), the palm glowing brighter until the bolt leaves
 * it, timed to the rules' wind-up; as it leaves, a flash and arcs at the palm; and the bolt flying from the palm down
 * onto where it bursts, trailing a crackling streak, its light on the floor. The burst is the EMP's own
 * (`emp-effects.ts`). Its light goes through the light map.
 */
export class PalmEffects {
  private readonly fistGlow: FistGlow;
  private readonly heads: GlowPoints;
  private readonly lightning: ForkedLightning;
  private readonly hand: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly launches = new Map<number, Launch>();
  /** The cast winding up: how long until the bolt leaves, and how long it has wound up. */
  private casting: { seconds: number; age: number } | null = null;

  constructor(
    private readonly game: { renderer: SceneRenderer; state: GameState },
    private readonly stroke: Stroke,
    private readonly look: PalmLook,
  ) {
    const { renderer } = game;
    this.fistGlow = new FistGlow(renderer);
    this.heads = new GlowPoints(renderer, look.colour, BOLTS);
    this.lightning = new ForkedLightning(stroke);
  }

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'Signal' && e.name === EMP_SIGNALS.fired && e.kind === 'palm') this.cast(e.seconds ?? 0);
    }
  }

  /** U-7 thrusting its palm out, the bolt leaving it in `seconds`. */
  cast(seconds: number): void {
    this.game.renderer.playActor(this.heroId(), 'attack', undefined, { clip: this.look.clip });
    this.casting = { seconds, age: 0 };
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

  /** The palm glowing brighter as the cast winds up, and flashing as the bolt leaves it. */
  private drawCharge(frameSeconds: number, found: boolean): void {
    const { casting, hand, look } = this;
    if (!casting) {
      this.fistGlow.hide();
      return;
    }
    casting.age += frameSeconds;
    if (casting.age >= casting.seconds) {
      this.casting = null;
      this.fistGlow.hide();
      const { release } = look;
      this.game.renderer.effects.flash(hand.x, hand.y, release.flash, look.colour, release.seconds);
      this.lightning.crawl(hand, release.crawl, look.colour, release.seconds * 1.5, release.arcs);
      return;
    }
    if (!found) return;
    const { charge } = look;
    const k = casting.age / casting.seconds;
    this.fistGlow.show(
      hand, this.elbow, lerp(charge.size[0], charge.size[1], k), lerp(charge.brightness[0], charge.brightness[1], k),
      look.colour, k * k * charge.whiteness, charge.light, charge.light * k,
    );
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
