import { lerp } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import { GlowPoints } from '../effects/glow-points';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type Enemy, type SimEvent } from '../rules/state';
import { isCarrier, PART_SIGNALS } from './carriers';
import { ForkedLightning } from './forked-lightning';
import { isBroken, linkProgress } from './link';

/**
 * How a machine carrying a part is marked: a glow of `colour` `size` tiles across and `strength` bright, where its part
 * sits, `heights` tiles up by kind (`defaultHeight` for a kind not listed), lighting the floor round it `lightRadius`
 * tiles wide at `light`. Once it's broken the glow pulses `pulseHz` times a second, swelling at each pulse's peak to
 * `brokenSize` times its size, `brokenStrength` times as bright and its light `brokenLight` times as strong.
 */
export interface CarrierLook {
  colour: number;
  size: number;
  strength: number;
  light: number;
  lightRadius: number;
  pulseHz: number;
  brokenSize: number;
  brokenStrength: number;
  brokenLight: number;
  heights: Readonly<Record<string, number>>;
}

/** At most this many carriers glow at once. */
const MOST_MARKED = 48;
/** Where a part sits on a kind the look doesn't list, in tiles up. */
const DEFAULT_HEIGHT = 0.5;
/** A part lost with its machine fizzles out: this many sparks, short arcs over this many tiles round it, and a flash. */
const LOST_SPARKS = 18;
const LOST_ARCS = 5;
const LOST_ARC_RADIUS = 0.3;
const LOST_FLASH = { size: 0.7, seconds: 0.2 };

/** The height a part sits at on a machine of this kind, in tiles. */
export const partHeight = (look: CarrierLook, kind: string): number => look.heights[kind] ?? DEFAULT_HEIGHT;

/** A carrier's glow this frame: its size and strength, and its light on the floor. */
export interface CarrierGlow {
  size: number;
  strength: number;
  light: number;
}

/**
 * How a carrier glows at `time` seconds: steady while whole; while broken, pulsing between its own and its broken
 * peak; and fading out as Link drains it, `drained` from 0 to 1.
 */
export function carrierGlow(look: CarrierLook, broken: boolean, drained: number, time: number, out: CarrierGlow): CarrierGlow {
  const pulse = broken ? 0.5 - 0.5 * Math.cos(time * Math.PI * 2 * look.pulseHz) : 0;
  const left = 1 - drained;
  out.size = look.size * (1 + (look.brokenSize - 1) * pulse) * (0.4 + 0.6 * left);
  out.strength = look.strength * (1 + (look.brokenStrength - 1) * pulse) * left;
  out.light = look.light * (1 + (look.brokenLight - 1) * pulse) * left;
  return out;
}

/**
 * Marks the machines carrying a part (`carriers.ts`) from the moment they appear: a warm glow where the part sits, its
 * light through the light map, pulsing once the machine is broken and ready to Link, and draining away while Link
 * drains it; and a fizzle of sparks and arcs as a part is lost with its machine. All the glows are one draw.
 */
export class CarrierMarks {
  private readonly glows: GlowPoints;
  private readonly sparks: Sparks;
  private readonly lightning: ForkedLightning;
  private readonly glow: CarrierGlow = { size: 0, strength: 0, light: 0 };
  private time = 0;

  constructor(private readonly game: Game<UnrecalledPlay>, private readonly look: CarrierLook) {
    const { renderer } = game;
    this.glows = new GlowPoints(renderer, look.colour, MOST_MARKED);
    const sparks = new Sparks(renderer);
    this.sparks = sparks;
    renderer.animate({ update: (_, frameSeconds) => sparks.update(frameSeconds) });
    const { lightning } = game.play.view;
    this.lightning = new ForkedLightning(lightning.strike.bind(lightning));
  }

  react(events: SimEvent[]): void {
    const { renderer, state } = this.game;
    for (const e of events) {
      if (e.type !== 'Signal' || e.name !== PART_SIGNALS.lost) continue;
      const kind = currentLevel(state).enemies.find((m) => m.id === e.enemyId)?.kind;
      const h = kind ? partHeight(this.look, kind) : DEFAULT_HEIGHT;
      this.sparks.burst(e.x, e.y, h, 0, 0, LOST_SPARKS, this.look.colour, Math.PI);
      this.lightning.crawl({ x: e.x, y: e.y, h }, LOST_ARC_RADIUS, this.look.colour, 0.25, LOST_ARCS);
      renderer.effects.flash(e.x, e.y, LOST_FLASH.size, this.look.colour, LOST_FLASH.seconds);
    }
  }

  draw(alpha: number, frameSeconds: number): void {
    this.time += frameSeconds;
    const { state, renderer } = this.game;
    const drain = linkProgress(state);
    this.glows.begin();
    for (const e of currentLevel(state).enemies) {
      if (!isCarrier(e)) continue;
      const drained = drain?.enemyId === e.id ? drain.share : 0;
      this.mark(e, alpha, isBroken(state, e), drained);
      renderer.glow(lerp(e.prevX, e.x, alpha), lerp(e.prevY, e.y, alpha), this.look.lightRadius, this.look.colour, this.glow.light);
    }
    this.glows.end();
  }

  private mark(e: Enemy, alpha: number, broken: boolean, drained: number): void {
    const glow = carrierGlow(this.look, broken, drained, this.time, this.glow);
    this.glows.add(lerp(e.prevX, e.x, alpha), lerp(e.prevY, e.y, alpha), partHeight(this.look, e.kind), glow.size, glow.strength);
  }
}
