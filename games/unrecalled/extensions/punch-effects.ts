import { lerp } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { DASH_MOVE } from './dash';
import { FINISHER_LANDED, finisherWindUp, PUNCH_NAMES, punchUnderWay } from './punches';

/** The finisher's wind-up glows this far ahead of U-7, in tiles, growing and brightening as it winds up. */
const WIND_UP = { ahead: 0.35, radius: { from: 0.5, to: 1.1 }, intensity: { from: 0.4, to: 3 } };
/** The finisher landing: a flash this far ahead of U-7, this big, for this long, and a jolt of the screen. */
const IMPACT = { ahead: 0.7, radius: 0.9, seconds: 0.12, shake: 0.35 };
/** The dash leaves a streak of light behind U-7: a glow left each frame, fading over `seconds`. */
const STREAK = { radius: 0.55, intensity: 1.6, seconds: 0.22 };
/** At most this many of the streak's glows at once, enough for a dash at a low frame rate. */
const STREAK_GLOWS = 24;

/**
 * Draws U-7's punches (`punches.ts`) and dash (`dash.ts`): each punch plays its clip over the punch's whole time, so
 * the finisher's cross is slowed to its long wind-up, which glows brighter at U-7's fist until the blow lands with a
 * flash and a jolt; the dash leaves a fading streak of light behind U-7.
 */
export class PunchEffects {
  private readonly streak = Array.from({ length: STREAK_GLOWS }, () => ({ x: 0, y: 0, age: Infinity }));
  private nextGlow = 0;

  constructor(private readonly game: Game<UnrecalledPlay>, private readonly colour: number) {}

  react(events: SimEvent[]): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if ((PUNCH_NAMES as readonly string[]).includes(e.name)) {
        const under = punchUnderWay(state);
        if (under?.name !== e.name) continue;
        const { startup, active, recovery } = under.punch;
        renderer.playActor(String(hero.id), e.name, startup + active + recovery);
      }
      if (e.name === FINISHER_LANDED) {
        const x = hero.x + hero.facingX * IMPACT.ahead;
        const y = hero.y + hero.facingY * IMPACT.ahead;
        renderer.effects.flash(x, y, IMPACT.radius, this.colour, IMPACT.seconds);
        renderer.shake(IMPACT.shake);
      }
    }
  }

  draw(frameSeconds: number): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    const k = finisherWindUp(state);
    if (k !== null) {
      const { ahead, radius, intensity } = WIND_UP;
      const x = hero.x + hero.facingX * ahead;
      const y = hero.y + hero.facingY * ahead;
      // Brightening slowly at first and sharply at the end, so the moment before the blow reads.
      renderer.glow(x, y, lerp(radius.from, radius.to, k), this.colour, lerp(intensity.from, intensity.to, k * k));
    }
    if (hero.move?.name === DASH_MOVE) {
      const glow = this.streak[this.nextGlow]!;
      glow.x = hero.x;
      glow.y = hero.y;
      glow.age = 0;
      this.nextGlow = (this.nextGlow + 1) % STREAK_GLOWS;
    }
    for (const glow of this.streak) {
      if (glow.age >= STREAK.seconds) continue;
      renderer.glow(glow.x, glow.y, STREAK.radius, this.colour, STREAK.intensity * (1 - glow.age / STREAK.seconds));
      glow.age += frameSeconds;
    }
  }
}
