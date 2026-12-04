import type { Game } from '../../../engine/game/game';
import { ImpactBursts } from '../effects/impact-bursts';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { basicAttackSettings, SWING_SIGNALS } from './basic-attack';
import { DASH_MOVE } from './dash';
import { ForkedLightning } from './forked-lightning';
import { PunchImpact, type ImpactDrawing, type PunchImpactLook } from './punch-impact';

/** The dash leaves a streak of light behind U-7: a glow left each frame, fading over `seconds`. */
const STREAK = { radius: 0.55, intensity: 1.6, seconds: 0.22 };
/** At most this many of the streak's glows at once, enough for a dash at a low frame rate. */
const STREAK_GLOWS = 24;

/**
 * Draws U-7's basic attack (`basic-attack.ts`) and dash (`dash.ts`): each swing plays U-7's `attack` clip over the
 * time between swings, each blow lands with its impact (`punch-impact.ts`), and the dash leaves a fading streak of
 * light behind U-7.
 */
export class SwingEffects {
  private readonly streak = Array.from({ length: STREAK_GLOWS }, () => ({ x: 0, y: 0, age: Infinity }));
  private nextGlow = 0;
  private readonly impact: PunchImpact;

  constructor(private readonly game: Game<UnrecalledPlay>, private readonly colour: number, impact: PunchImpactLook) {
    const { renderer } = game;
    const bursts = new ImpactBursts(renderer);
    const sparks = new Sparks(renderer);
    renderer.animate({
      update: (_, frameSeconds) => {
        bursts.update(frameSeconds);
        sparks.update(frameSeconds);
      },
      setAllVisible: (visible) => bursts.setAllVisible(visible),
    });
    const { view } = game.play;
    const lightning = new ForkedLightning(view.lightning.strike.bind(view.lightning));
    const drawing: ImpactDrawing = {
      burst: (x, y, h, size, brightness, seconds) => bursts.show(x, y, h, size, brightness, colour, seconds),
      sparks: (x, y, h, dirX, dirY, count, spread) => sparks.burst(x, y, h, dirX, dirY, count, colour, spread),
      arcs: (x, y, h, radius, count, seconds) => lightning.crawl({ x, y, h }, radius, colour, seconds, count),
      kickView: (dirX, dirY, tiles, seconds) => renderer.kick(dirX, dirY, tiles, seconds),
      jolt: (id, dirX, dirY, tiles, radians, seconds) => {
        view.kick(id, dirX, dirY, tiles);
        view.tilt(id, radians, seconds);
      },
    };
    this.impact = new PunchImpact(impact, drawing);
  }

  react(events: SimEvent[]): void {
    const { state, renderer } = this.game;
    for (const e of events) {
      if (e.type !== 'Signal' || e.name !== SWING_SIGNALS.swung) continue;
      const settings = basicAttackSettings(state);
      if (settings) renderer.playActor(String(state.hero.id), 'attack', settings.swingSeconds);
    }
    this.impact.react(events, currentLevel(state).enemies);
  }

  draw(frameSeconds: number): void {
    const { state, renderer } = this.game;
    const { hero } = state;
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
