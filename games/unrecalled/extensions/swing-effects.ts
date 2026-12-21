import * as THREE from 'three';
import { createRng, next } from '../../../engine/core/rng';
import type { Game } from '../../../engine/game/game';
import type { BranchingLightning } from '../effects/branching-lightning';
import { DustRings } from '../effects/dust-rings';
import { FistGlow, type ArmPoint } from '../effects/fist-glow';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { lunging, swingUnderWay } from './basic-attack';
import type { HitKind } from './combo';
import { DASH_MOVE } from './dash';
import { ForkedLightning } from './forked-lightning';
import { HitClips, type HitClip } from './hit-clips';
import { HAND_CURRENT } from './link-effects';
import { PunchCharge, type ChargeDrawing, type PunchChargeLook } from './punch-charge';
import { PunchImpact, type ImpactDrawing, type PunchImpactLook } from './punch-impact';
import { PunchWindUp } from './punch-wind-up';

/** The dash leaves a streak of light behind U-7: a glow left each frame, fading over `seconds`. */
const STREAK = { radius: 0.55, intensity: 1.6, seconds: 0.22 };
/** At most this many of the streak's glows at once, enough for a dash at a low frame rate. */
const STREAK_GLOWS = 24;
/**
 * The fist's glow over a wind-up, from its start to the blow: how big it is across, in tiles, how bright, how far its
 * light reaches and how strong that is, each at a fist glow of 1 and for the punch's fist, the size and reach scaled by
 * each fist's own `glow` (`FISTS` in `punch-wind-up.ts`); and from what share of the way it turns white-hot.
 * At full charge it matches Link's hand marking a machine.
 */
const FIST_GLOW = { size: [0.2, 0.7], brightness: [0.5, 1.2], reach: [0.5, 1.8], light: [0.4, 3], whiteFrom: 0.45 } as const;
/** The fist's glow is tinted this share of the way from U-7's core colour to the charge's blue-white. */
const CHARGE_TINT = 0.3;
/** The discharge bolt is this thick at a brightness of 1. */
const DISCHARGE_WIDTH = 1.4;
/** Seeds the look's own random numbers for the charge, apart from the rules'. */
const CHARGE_SEED = 528;
/** The light a blow's dome throws on the floor and round it: how far it reaches against the dome's size, and how strong it is. */
const DOME_LIGHT = { reach: 1.8, intensity: 1.6 };
/**
 * A strike of a blow comes down from this far out from the machine's edge, in tiles, and this high, onto its body
 * within this share of its radius of its middle.
 */
/** How far round the machine's middle a strike lands, in tiles. */
const STRIKE_SCATTER = 0.25;

/** How hard the fists' blows land: the punch's, the hook's, and each machine the slam comes down on. */
export interface ImpactLooks {
  punch: PunchImpactLook;
  hook: PunchImpactLook;
  slam: PunchImpactLook;
}

/** How U-7's fist crackles with charge: its look, its colour and what to do as a charge fizzles out, such as a sound. */
export interface ChargeStyle {
  look: PunchChargeLook;
  colour: number;
  fizzled: () => void;
}

/**
 * Draws U-7's basic attack (`basic-attack.ts`) and dash (`dash.ts`): each punch charges U-7's left fist, and each hook
 * its right (`FISTS` in `punch-wind-up.ts`), the way Link's hand
 * glows, brighter and hotter (`punch-wind-up.ts`) with a flicker, Link's current crawling over it and crackling with
 * electric charge (`punch-charge.ts`); each hit of the combo plays its clip (`hit-clips.ts`) so its blow in the clip
 * lands as the rules' does; each blow of the fists lands with its impact, a small EMP (`punch-impact.ts`), smaller for
 * the hook, and the slam's on each machine it comes down on; and the dash and the lunge leave a fading streak of light
 * behind U-7.
 */
export class SwingEffects {
  private readonly streak = Array.from({ length: STREAK_GLOWS }, () => ({ x: 0, y: 0, age: Infinity }));
  private nextGlow = 0;
  private readonly impacts: PunchImpact[];
  private readonly clips: HitClips;
  private readonly windUp: PunchWindUp;
  private readonly fistGlow: FistGlow;
  private readonly charge: PunchCharge;
  private readonly glowColour: number;
  private readonly fist: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly lightning: ForkedLightning;
  private untilCurrent = 0;
  /** The last blow's dome's light: where, how big, how bright, and how long it has left of `seconds`. */
  private readonly domeLight = { x: 0, y: 0, reach: 0, intensity: 0, left: 0, seconds: 1 };

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly colour: number,
    looks: ImpactLooks,
    clips: Record<HitKind, HitClip>,
    private readonly style: ChargeStyle,
    dustColour: number,
  ) {
    const { renderer } = game;
    const dust = new DustRings(renderer);
    const sparks = new Sparks(renderer);
    this.fistGlow = new FistGlow(renderer);
    this.windUp = new PunchWindUp(game.state.hero.id);
    renderer.animate({
      update: (_, frameSeconds) => {
        dust.update(frameSeconds);
        sparks.update(frameSeconds);
      },
      setAllVisible: (visible) => {
        dust.setAllVisible(visible);
        if (!visible) this.fistGlow.hide();
      },
    });
    const { view } = game.play;
    const lightning = new ForkedLightning(view.lightning.strike.bind(view.lightning));
    this.lightning = lightning;
    const drawing: ImpactDrawing = {
      dome: (x, y, size, brightness, seconds) => {
        view.domes.show(x, y, size / 2, colour, seconds, brightness);
        const light = this.domeLight;
        light.x = x;
        light.y = y;
        light.reach = size * DOME_LIGHT.reach;
        light.intensity = brightness * DOME_LIGHT.intensity;
        light.left = light.seconds = seconds;
      },
      strike: (x, y, h, radius, toX, toY, delay) => strikeOnto(view.branching, x, y, h, radius, toX, toY, colour, delay),
      sparks: (x, y, h, dirX, dirY, count, spread) => sparks.burst(x, y, h, dirX, dirY, count, colour, spread),
      arcs: (x, y, h, radius, count, seconds, delay) => lightning.crawl({ x, y, h }, radius, colour, seconds, count, delay),
      dust: (x, y, size, thickness, seconds) => dust.show(x, y, size, thickness, dustColour, seconds),
      kickView: (dirX, dirY, tiles, seconds) => renderer.kick(dirX, dirY, tiles, seconds),
      shakeView: (amount) => renderer.shake(amount),
      jolt: (id, dirX, dirY, tiles, radians, seconds) => {
        view.kick(id, dirX, dirY, tiles);
        view.tilt(id, radians, seconds);
      },
      flash: (id, glow, seconds) => view.flash(id, glow, seconds),
    };
    this.impacts = [
      new PunchImpact(looks.punch, drawing, ['punch']),
      new PunchImpact(looks.hook, drawing, ['hook']),
      new PunchImpact(looks.slam, drawing, ['slamC']),
    ];
    const hero = String(game.state.hero.id);
    this.clips = new HitClips(game.state.hero.id, clips, {
      play: (clip, seconds) => renderer.playActor(hero, 'attack', seconds, { clip }),
      retime: (seconds) => renderer.retimeActor(hero, seconds),
    });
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
    this.clips.react(events, swingUnderWay(state));
    // The fist charging, before this frame's swing might start another.
    const winding = this.windUp.fist;
    const found = winding !== null && renderer.actorBone(String(state.hero.id), winding.hand, this.fist);
    this.charge.react(events, found ? this.fist : null);
    this.windUp.react(events);
    for (const impact of this.impacts) impact.react(events, currentLevel(state).enemies);
  }

  draw(frameSeconds: number): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    const swing = swingUnderWay(state);
    this.clips.advance(frameSeconds, !hero.moving && swing === null);
    this.drawWindUp(frameSeconds);
    this.drawDomeLight(frameSeconds);
    if (hero.move?.name === DASH_MOVE || lunging(state)) {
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

  private drawDomeLight(frameSeconds: number): void {
    const light = this.domeLight;
    if (light.left <= 0) return;
    const fade = light.left / light.seconds;
    this.game.renderer.glow(light.x, light.y, light.reach, this.colour, light.intensity * fade * fade);
    light.left -= frameSeconds;
  }

  /**
   * U-7's fist glowing as it winds up, growing and turning white-hot with an unsteady flicker, crackling with charge,
   * and dying away, fizzling out, if the blow doesn't land.
   */
  private drawWindUp(frameSeconds: number): void {
    const { windUp, charge, fistGlow, fist, elbow } = this;
    const { look } = this.style;
    const { state, renderer } = this.game;
    const id = String(state.hero.id);
    const bones = windUp.fist;
    const found = bones !== null && renderer.actorBone(id, bones.hand, fist) && renderer.actorBone(id, bones.elbow, elbow);
    if (windUp.windingUp && !swingUnderWay(state)) {
      windUp.cancel();
      charge.cancel(found ? fist : null);
    }
    windUp.advance(frameSeconds);
    const k = windUp.charge;
    if (found && windUp.windingUp) {
      charge.crackle(frameSeconds, k, fist, elbow);
      this.crawlCurrent(frameSeconds);
    }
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
      fist, elbow, at(FIST_GLOW.size) * bones.glow, at(FIST_GLOW.brightness) * shown, this.glowColour, white,
      at(FIST_GLOW.reach) * bones.glow, at(FIST_GLOW.light) * shown,
    );
  }

  /** Link's little current crawling over the fist while it charges, in U-7's core colour. */
  private crawlCurrent(frameSeconds: number): void {
    this.untilCurrent -= frameSeconds;
    if (this.untilCurrent > 0) return;
    this.untilCurrent = HAND_CURRENT.seconds;
    this.lightning.crawl(this.fist, HAND_CURRENT.radius, this.colour, HAND_CURRENT.seconds * 1.4, HAND_CURRENT.strokes);
  }
}

/**
 * One of the EMP's branching bolts from the middle of a dome at (x, y), `radius` tiles across and `h` up, onto a
 * machine's body somewhere round (toX, toY), branching inside the dome as the EMP's do.
 */
function strikeOnto(
  branching: BranchingLightning, x: number, y: number, h: number, radius: number, toX: number, toY: number, colour: number,
  delay: number,
): void {
  const around = Math.random() * Math.PI * 2;
  const aimX = toX + Math.cos(around) * STRIKE_SCATTER * Math.random();
  const aimY = toY + Math.sin(around) * STRIKE_SCATTER * Math.random();
  const dx = aimX - x;
  const dy = aimY - y;
  const dh = (Math.random() - 0.5) * 0.3;
  const length = Math.hypot(dx, dy, dh) || 1;
  branching.branch({ x, y, h, radius }, x, y, h, dx / length, dy / length, dh / length, Math.max(length, radius * 0.6), 1, delay, colour);
}

const between = (range: readonly [number, number]): number => range[0] + Math.random() * (range[1] - range[0]);
