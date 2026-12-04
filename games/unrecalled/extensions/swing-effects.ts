import type { Game } from '../../../engine/game/game';
import { FistGlow, type ArmPoint } from '../effects/fist-glow';
import { ImpactBursts } from '../effects/impact-bursts';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { basicAttackSettings, SWING_SIGNALS, swingUnderWay } from './basic-attack';
import { DASH_MOVE } from './dash';
import { ForkedLightning } from './forked-lightning';
import { PunchImpact, type ImpactDrawing, type PunchImpactLook } from './punch-impact';
import { PunchWindUp } from './punch-wind-up';

/** The dash leaves a streak of light behind U-7: a glow left each frame, fading over `seconds`. */
const STREAK = { radius: 0.55, intensity: 1.6, seconds: 0.22 };
/** At most this many of the streak's glows at once, enough for a dash at a low frame rate. */
const STREAK_GLOWS = 24;
/** The fist U-7 punches with, and its forearm's start, by their bones' names: its `Punch` clip jabs with the left. */
const FIST = 'hand_l';
const ELBOW = 'lowerarm_l';
/**
 * The fist's glow over a wind-up, from its start to the blow: how big it is across, in tiles, how bright, how far its
 * light reaches and how strong that is, each at a fist glow of 1; and from what share of the way it turns white-hot.
 */
const FIST_GLOW = { size: [0.08, 0.28], brightness: [0.6, 3.2], reach: [0.5, 1.8], light: [0.4, 3], whiteFrom: 0.45 } as const;

/**
 * Draws U-7's basic attack (`basic-attack.ts`) and dash (`dash.ts`): each swing winds up U-7's fist, glowing brighter
 * and hotter (`punch-wind-up.ts`), and plays its `attack` clip so the fist is out furthest (`clipImpact` of the way
 * through) as the blow lands, the rest of it over what's left of the time between swings; each blow lands with its
 * impact (`punch-impact.ts`); and the dash leaves a fading streak of light behind U-7.
 */
export class SwingEffects {
  private readonly streak = Array.from({ length: STREAK_GLOWS }, () => ({ x: 0, y: 0, age: Infinity }));
  private nextGlow = 0;
  private readonly impact: PunchImpact;
  private readonly windUp: PunchWindUp;
  private readonly fistGlow: FistGlow;
  private readonly fist: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly colour: number,
    private readonly look: PunchImpactLook,
    private readonly clipImpact: number,
  ) {
    const { renderer } = game;
    const bursts = new ImpactBursts(renderer);
    const sparks = new Sparks(renderer);
    this.fistGlow = new FistGlow(renderer);
    this.windUp = new PunchWindUp(game.state.hero.id);
    renderer.animate({
      update: (_, frameSeconds) => {
        bursts.update(frameSeconds);
        sparks.update(frameSeconds);
      },
      setAllVisible: (visible) => {
        bursts.setAllVisible(visible);
        if (!visible) this.fistGlow.hide();
      },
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
      flash: (id, glow, seconds) => view.flash(id, glow, seconds),
    };
    this.impact = new PunchImpact(look, drawing);
  }

  react(events: SimEvent[]): void {
    const { state, renderer } = this.game;
    const settings = basicAttackSettings(state);
    const hero = String(state.hero.id);
    for (const e of events) {
      if (e.type !== 'Signal' || !settings) continue;
      const windUp = e.seconds ?? 0;
      if (e.name === SWING_SIGNALS.swung && e.actorId === state.hero.id) {
        // Wound up so the fist is out furthest as the blow lands; with no wind-up the blow is already in, and the
        // clip plays out over the swing.
        renderer.playActor(hero, 'attack', windUp > 0 ? windUp / this.clipImpact : settings.swingSeconds);
      } else if (e.name === SWING_SIGNALS.landed || e.name === SWING_SIGNALS.missed) {
        renderer.retimeActor(hero, Math.max(settings.swingSeconds - settings.windUp, settings.rooted));
      }
    }
    this.windUp.react(events);
    this.impact.react(events, currentLevel(state).enemies);
  }

  draw(frameSeconds: number): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    this.drawWindUp(frameSeconds);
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

  /** U-7's fist glowing as it winds up, growing and turning white-hot, and dying away if the blow doesn't land. */
  private drawWindUp(frameSeconds: number): void {
    const { windUp, fistGlow, fist, elbow, look } = this;
    const { state, renderer } = this.game;
    if (windUp.windingUp && !swingUnderWay(state)) windUp.cancel();
    windUp.advance(frameSeconds);
    const shown = windUp.shown * look.fistGlow;
    const id = String(state.hero.id);
    if (shown <= 0 || !renderer.actorBone(id, FIST, fist) || !renderer.actorBone(id, ELBOW, elbow)) {
      fistGlow.hide();
      return;
    }
    const k = windUp.charge;
    const at = (range: readonly [number, number]) => range[0] + (range[1] - range[0]) * k;
    const white = Math.max(0, (k - FIST_GLOW.whiteFrom) / (1 - FIST_GLOW.whiteFrom));
    fistGlow.show(
      fist, elbow, at(FIST_GLOW.size), at(FIST_GLOW.brightness) * shown, this.colour, white * white,
      at(FIST_GLOW.reach), at(FIST_GLOW.light) * shown,
    );
  }
}
