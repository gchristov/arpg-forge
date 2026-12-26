import { dist, lerp } from '../../../engine/core/math';
import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import { DustRings } from '../effects/dust-rings';
import { FistGlow, type ArmPoint } from '../effects/fist-glow';
import { GlowPoints } from '../effects/glow-points';
import { GroundCracks } from '../effects/ground-cracks';
import type { GameState, SimEvent } from '../rules/state';
import { EMP_SIGNALS, empMissiles } from './emp-cannon';
import { ForkedLightning, type Stroke } from './forked-lightning';
import { chargeArcs, chargeFlicker } from './punch-charge';

/** U-7's ground-punch clips, being tried side by side, by their names in its model. */
export const GROUND_PUNCHES = ['NinjaJump_Land', 'Farm_PlantSeed'] as const;
export type GroundPunch = (typeof GROUND_PUNCHES)[number];

/** A ground punch: the hand that strikes and its forearm, by their bones, and how far into its clip it strikes. */
export interface GroundPunchClip {
  hand: string;
  elbow: string;
  impact: number;
}

/**
 * How the EMP's seismic strike looks (`emp-cannon.ts`), for the look only, in tiles and seconds, `punch` the clip it's
 * played with now (read each strike, so the Tools panel and the bench can switch it):
 *
 * - `charge`: as U-7 winds up, the striking fist glows from `size[0]` to `size[1]` across and `brightness[0]` to
 *   `brightness[1]`, turning `whiteness` of the way to white, flickering `flicker` (0 to 1), crackling with up to `arcs`
 *   arcs `arcLength` round, and lighting the floor `light` round.
 * - `impact`: as the fist strikes, cracks `cracks` across and a ring of dust `dust` across round it, the view shaken
 *   `shake`.
 * - `trail`: the shock tearing a line of cracks through the floor behind it, one `cracks` across every `spacing`,
 *   lying `crackSeconds`, and kicking up dust `dust` across at every `dustEvery`th; its head a pulsing glow `head` across
 *   `pulseHz` times a second, lighting the floor `light` round.
 * - `eruption`: where it erupts, cracks `cracks` times the burst's radius across, lying `crackSeconds`, and dust.
 */
export interface SeismicLook {
  punch: GroundPunch;
  clips: Record<GroundPunch, GroundPunchClip>;
  charge: {
    size: [number, number]; brightness: [number, number]; whiteness: number; flicker: number; arcs: number; arcLength: number;
    light: number;
  };
  impact: { cracks: number; crackSeconds: number; dust: number; dustSeconds: number; shake: number };
  trail: {
    spacing: number; cracks: number; crackSeconds: number; dust: number; dustSeconds: number; dustEvery: number;
    head: number; pulseHz: number; light: number;
  };
  eruption: { cracks: number; crackSeconds: number; dust: number; dustSeconds: number };
}

/** The colours it's drawn in: the shock's glow and cracks' heat, the charge's arcs, the cracks dark, and its dust. */
export interface SeismicColours {
  glow: number;
  charge: number;
  cracks: number;
  dust: number;
}

/** The cracks and dust lie, and the head glows, this far off the floor. */
const HEAD_HEIGHT = 0.08;
/** Each crack along the line strays this far either side of the shock's path. */
const STRAY = 0.08;
/** The charge's arcs are laid afresh this often. */
const ARC_REFRESH = 0.05;
/** The most cracks and dust rings lying at once: a whole line of them, the fist's and the eruption's. */
const CRACKS = 32;
const DUST = 14;

/** Where a shock's line of cracks has reached, by the shock's id. */
interface Line {
  x: number;
  y: number;
  laid: number;
}

/**
 * The EMP delivered as a seismic strike: U-7 drives a fist into the floor, played from the ground-punch clip picked
 * (`punch`) timed so it strikes as the rules' shock sets off, the fist glowing and crackling with charge as it winds up;
 * as it strikes, cracks and dust round the fist and the view shaken; and as the shock runs underground, a line of
 * glowing cracks tearing through the floor behind it with dust kicking up, its head a pulsing glow; and where it
 * erupts, wider cracks and dust under the EMP's own burst (`emp-effects.ts`). Its light goes through the light map.
 */
export class SeismicEffects {
  private readonly cracks: GroundCracks;
  private readonly dust: DustRings;
  private readonly fistGlow: FistGlow;
  private readonly heads: GlowPoints;
  private readonly lightning: ForkedLightning;
  private readonly lines = new Map<number, Line>();
  private readonly fist: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };
  /** The strike winding up: its clip, how long until the fist strikes, and how long it has wound up. */
  private striking: { clip: GroundPunchClip; seconds: number; age: number } | null = null;
  private sinceArcs = Infinity;
  private time = 0;

  constructor(
    private readonly game: { renderer: SceneRenderer; state: GameState },
    stroke: Stroke,
    private readonly look: SeismicLook,
    private readonly colours: SeismicColours,
  ) {
    const { renderer } = game;
    this.cracks = new GroundCracks(renderer, CRACKS);
    this.dust = new DustRings(renderer, DUST);
    this.fistGlow = new FistGlow(renderer);
    this.heads = new GlowPoints(renderer, colours.glow, 4);
    this.lightning = new ForkedLightning(stroke);
    renderer.animate({
      update: (_, frameSeconds) => {
        this.cracks.update(frameSeconds);
        this.dust.update(frameSeconds);
      },
      setAllVisible: (visible) => {
        this.cracks.setAllVisible(visible);
        this.dust.setAllVisible(visible);
        if (!visible) this.fistGlow.hide();
      },
    });
  }

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type !== 'Signal' || e.kind !== 'seismic') continue;
      if (e.name === EMP_SIGNALS.fired) this.strike(e.seconds ?? 0);
      if (e.name === EMP_SIGNALS.burst) this.erupt(e.x, e.y, e.radius ?? 1);
    }
  }

  /** U-7 driving its fist into the floor, striking in `seconds`. */
  strike(seconds: number): void {
    const clip = this.look.clips[this.look.punch];
    const length = seconds / Math.max(0.01, clip.impact);
    this.game.renderer.playActor(this.heroId(), 'attack', length, { clip: this.look.punch });
    this.striking = { clip, seconds, age: 0 };
    this.sinceArcs = Infinity;
  }

  /** Each frame, `alpha` of the way from the previous step to the latest. */
  draw(alpha: number, frameSeconds: number): void {
    this.time += frameSeconds;
    this.drawCharge(frameSeconds);
    this.heads.begin();
    this.drawShocks(alpha);
    this.heads.end();
  }

  private heroId(): string {
    return String(this.game.state.hero.id);
  }

  /** The fist glowing hotter and crackling as it winds up, and striking the floor as the wind-up ends. */
  private drawCharge(frameSeconds: number): void {
    const { striking, fist, elbow } = this;
    if (!striking) {
      this.fistGlow.hide();
      return;
    }
    const { renderer } = this.game;
    const id = this.heroId();
    const found = renderer.actorBone(id, striking.clip.hand, fist) && renderer.actorBone(id, striking.clip.elbow, elbow);
    striking.age += frameSeconds;
    if (striking.age >= striking.seconds) {
      this.striking = null;
      this.fistGlow.hide();
      if (found) this.impact(fist.x, fist.y);
      return;
    }
    if (!found) return;
    const { charge } = this.look;
    const k = striking.age / striking.seconds;
    const flicker = chargeFlicker(charge.flicker, Math.random());
    this.fistGlow.show(
      fist, elbow, lerp(charge.size[0], charge.size[1], k), lerp(charge.brightness[0], charge.brightness[1], k) * flicker,
      this.colours.glow, k * k * charge.whiteness, charge.light, charge.light * k,
    );
    this.sinceArcs += frameSeconds;
    if (this.sinceArcs < ARC_REFRESH) return;
    this.sinceArcs = 0;
    this.lightning.crawl(fist, charge.arcLength * (0.4 + 0.6 * k), this.colours.charge, ARC_REFRESH * 1.4, chargeArcs(k, charge.arcs));
  }

  /** The fist striking the floor at (x, y). */
  private impact(x: number, y: number): void {
    const { impact } = this.look;
    const { colours } = this;
    this.cracks.show(x, y, impact.cracks, colours.cracks, colours.glow, impact.crackSeconds);
    this.dust.show(x, y, impact.dust, 1, colours.dust, impact.dustSeconds);
    this.game.renderer.shake(impact.shake);
  }

  /** Each shock running underground: its head glowing, and a line of cracks laid behind it as it goes. */
  private drawShocks(alpha: number): void {
    const { state, renderer } = this.game;
    const { trail } = this.look;
    const { lines, colours } = this;
    for (const id of lines.keys()) if (!empMissiles(state).some((m) => m.id === id)) lines.delete(id);
    for (const m of empMissiles(state)) {
      if (m.delivery !== 'seismic' || m.waitFor > 0 || m.levelId !== state.levelId) continue;
      const x = lerp(m.prevX, m.x, alpha);
      const y = lerp(m.prevY, m.y, alpha);
      let line = lines.get(m.id);
      if (!line) {
        line = { x: m.prevX, y: m.prevY, laid: 0 };
        lines.set(m.id, line);
      }
      for (let left = dist(line.x, line.y, x, y); left >= trail.spacing; left -= trail.spacing) {
        const along = trail.spacing / left;
        line.x += (x - line.x) * along;
        line.y += (y - line.y) * along;
        const stray = (Math.random() - 0.5) * 2 * STRAY;
        const across = { x: -(y - line.y), y: x - line.x };
        const length = Math.hypot(across.x, across.y) || 1;
        this.cracks.show(line.x + (across.x / length) * stray, line.y + (across.y / length) * stray, trail.cracks, colours.cracks, colours.glow, trail.crackSeconds);
        if (line.laid++ % trail.dustEvery === 0) this.dust.show(line.x, line.y, trail.dust, 0.7, colours.dust, trail.dustSeconds);
      }
      const pulse = 1 + 0.3 * Math.sin(this.time * trail.pulseHz * Math.PI * 2);
      this.heads.add(x, y, HEAD_HEIGHT, trail.head * pulse, 1.4);
      renderer.glow(x, y, trail.light, colours.glow, 1.6 * pulse);
    }
  }

  /** The shock erupting at (x, y), `radius` round: wider cracks and dust under the EMP's burst. */
  private erupt(x: number, y: number, radius: number): void {
    const { eruption } = this.look;
    const { colours } = this;
    this.cracks.show(x, y, radius * eruption.cracks, colours.cracks, colours.glow, eruption.crackSeconds);
    this.dust.show(x, y, radius * eruption.dust, 1, colours.dust, eruption.dustSeconds);
  }
}
