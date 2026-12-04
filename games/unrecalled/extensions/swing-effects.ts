import * as THREE from 'three';
import { createRng, next } from '../../../engine/core/rng';
import type { Game } from '../../../engine/game/game';
import { FistGlow, type ArmPoint } from '../effects/fist-glow';
import { ImpactBursts } from '../effects/impact-bursts';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { basicAttackSettings, SWING_SIGNALS, swingUnderWay } from './basic-attack';
import { DASH_MOVE } from './dash';
import { ForkedLightning } from './forked-lightning';
import { PunchCharge, type ChargeDrawing, type PunchChargeLook } from './punch-charge';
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
/** The fist's glow is tinted this share of the way from U-7's core colour to the charge's blue-white. */
const CHARGE_TINT = 0.3;
/** The discharge bolt is this thick at a brightness of 1. */
const DISCHARGE_WIDTH = 1.4;
/** Seeds the look's own random numbers for the charge, apart from the rules'. */
const CHARGE_SEED = 528;

/** How U-7's fist crackles with charge: its look, its colour and what to do as a charge fizzles out, such as a sound. */
export interface ChargeStyle {
  look: PunchChargeLook;
  colour: number;
  fizzled: () => void;
}

/**
 * Draws U-7's basic attack (`basic-attack.ts`) and dash (`dash.ts`): each swing winds up U-7's fist, glowing brighter
 * and hotter (`punch-wind-up.ts`) with a flicker and crackling with electric charge (`punch-charge.ts`), and plays its `attack` clip so the fist is out furthest (`clipImpact` of the way
 * through) as the blow lands, the rest of it over what's left of the time between swings; each blow lands with its
 * impact (`punch-impact.ts`); and the dash leaves a fading streak of light behind U-7.
 */
export class SwingEffects {
  private readonly streak = Array.from({ length: STREAK_GLOWS }, () => ({ x: 0, y: 0, age: Infinity }));
  private nextGlow = 0;
  private readonly impact: PunchImpact;
  private readonly windUp: PunchWindUp;
  private readonly fistGlow: FistGlow;
  private readonly charge: PunchCharge;
  private readonly glowColour: number;
  private readonly fist: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly colour: number,
    private readonly look: PunchImpactLook,
    private readonly clipImpact: number,
    style: ChargeStyle,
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
      arcs: (x, y, h, radius, count, seconds, delay) => lightning.crawl({ x, y, h }, radius, colour, seconds, count, delay),
      kickView: (dirX, dirY, tiles, seconds) => renderer.kick(dirX, dirY, tiles, seconds),
      jolt: (id, dirX, dirY, tiles, radians, seconds) => {
        view.kick(id, dirX, dirY, tiles);
        view.tilt(id, radians, seconds);
      },
      flash: (id, glow, seconds) => view.flash(id, glow, seconds),
    };
    this.impact = new PunchImpact(look, drawing);
    const chargeColour = style.colour;
    this.glowColour = new THREE.Color(colour).lerp(new THREE.Color(chargeColour), CHARGE_TINT).getHex();
    const random = createRng(CHARGE_SEED);
    const charging: ChargeDrawing = {
      arc: (from, to, seconds, width) => view.lightning.strike(from.x, from.y, from.h, to.x, to.y, to.h, chargeColour, seconds, 0, width),
      // Spread all the way round, so they spit every way.
      sparks: (at, count) => sparks.burst(at.x, at.y, at.h, 1, 0, count, chargeColour, Math.PI),
      bolt: (from, to, brightness, seconds) => lightning.bolt(from, to, chargeColour, seconds, DISCHARGE_WIDTH * brightness),
      fizzled: style.fizzled,
    };
    this.charge = new PunchCharge(game.state.hero.id, style.look, charging, () => next(random));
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
    this.charge.react(events, renderer.actorBone(hero, FIST, this.fist) ? this.fist : null);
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

  /**
   * U-7's fist glowing as it winds up, growing and turning white-hot with an unsteady flicker, crackling with charge,
   * and dying away, fizzling out, if the blow doesn't land.
   */
  private drawWindUp(frameSeconds: number): void {
    const { windUp, charge, fistGlow, fist, elbow, look } = this;
    const { state, renderer } = this.game;
    const id = String(state.hero.id);
    const found = renderer.actorBone(id, FIST, fist) && renderer.actorBone(id, ELBOW, elbow);
    if (windUp.windingUp && !swingUnderWay(state)) {
      windUp.cancel();
      charge.cancel(found ? fist : null);
    }
    windUp.advance(frameSeconds);
    const k = windUp.charge;
    if (found && windUp.windingUp) charge.crackle(frameSeconds, k, fist, elbow);
    const flicker = charge.flicker(frameSeconds);
    const shown = windUp.shown * look.fistGlow * flicker;
    if (shown <= 0 || !found) {
      fistGlow.hide();
      return;
    }
    const at = (range: readonly [number, number]) => range[0] + (range[1] - range[0]) * k;
    const hot = Math.max(0, (k - FIST_GLOW.whiteFrom) / (1 - FIST_GLOW.whiteFrom));
    // A surge of the flicker flashes it whiter.
    const white = Math.min(1, hot * hot + Math.max(0, flicker - 1));
    fistGlow.show(
      fist, elbow, at(FIST_GLOW.size), at(FIST_GLOW.brightness) * shown, this.glowColour, white,
      at(FIST_GLOW.reach), at(FIST_GLOW.light) * shown,
    );
  }
}
