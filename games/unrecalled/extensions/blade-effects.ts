import * as THREE from 'three';
import type { Game } from '../../../engine/game/game';
import { BladeTrail } from '../effects/blade-trail';
import { DustRings } from '../effects/dust-rings';
import type { ArmPoint } from '../effects/fist-glow';
import { PlasmaBlade } from '../effects/plasma-blade';
import { softGlow } from '../effects/soft-glow';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { basicAttackSettings, swingUnderWay } from './basic-attack';
import { BladeSnap } from './blade-snap';
import { COMBO_SIGNALS, isCut } from './combo';
import { lastBlowAt, SWING_SIGNALS } from './combo-blows';
import { ForkedLightning } from './forked-lightning';

/**
 * U-7's plasma blade, for the look only, in tiles and seconds:
 *
 * - `from`: where on the right forearm it comes out, as a share of the way from the elbow to the hand.
 * - `length`: how far it reaches from there, along the forearm and past the fist, at a blade reach of 1.
 * - `core` and `glow`: how wide its bright core and the soft glow round it are.
 * - `white`: how far its core is turned from U-7's core colour to white; `brightness`: how bright it burns.
 * - `snapOut` and `foldIn`: how long it takes to snap out and to fold away.
 * - `flash`: the burst of light at the fist as it snaps out: how big, how bright on top of the blade, and how long.
 * - `light`: how far its light reaches round it and how strong it is.
 * - `trail`: the ribbon it sweeps as it swings: how long it fades over, how bright, and from what share of the way up
 *   the blade to its tip, its light falling away inwards from the tip (`falloff`, steeper the higher, as in
 *   `effects/blade-trail.ts`).
 */
export interface PlasmaBladeLook {
  from: number;
  length: number;
  core: number;
  glow: number;
  white: number;
  brightness: number;
  snapOut: number;
  foldIn: number;
  flash: { size: number; brightness: number; seconds: number };
  light: { reach: number; intensity: number };
  trail: { seconds: number; brightness: number; from: number; falloff: number };
}

/**
 * A blade landing, for the look only: how many `sparks`, fanning out how far (`spread`, radians), how many short `arcs`
 * along the cut, the bright `slash` across the machine (how long, how long it shows and how thick), how much the
 * machine flashes, and how many times more of all of it the flurry's last blow has.
 */
export interface BladeHitLook {
  sparks: number;
  spread: number;
  arcs: number;
  slash: { length: number; seconds: number; width: number };
  machineFlash: number;
  last: number;
}

/**
 * The slam landing, for the look only, each but how long scaled by the finisher's power: its dome (brightness, how
 * long; it's as big as the slam's reach, which the rules send), the light it throws, the ring of dust (tiles across,
 * how thick, how long), the view's kick and shake, and the forked bolts thrown out from it.
 */
export interface SlamLook {
  domeBrightness: number;
  seconds: number;
  light: number;
  dust: number;
  dustThickness: number;
  dustSeconds: number;
  screenKick: number;
  screenShake: number;
  bolts: number;
}

/** U-7's sword arm, by its bones' names: the sword clips swing with the right. */
const ELBOW = 'lowerarm_r';
const HAND = 'hand_r';
/** The trail is swept from this share of the wind-up to this long after the last blow. */
const TRAIL_WINDOW = { from: 0.6, after: 0.08 };
/** Arcs and the slash cross the machine at this height, in tiles, tilting this much along it. */
const CUT = { height: 0.5, tilt: 0.3, arcSeconds: 0.12 };
/** The blade's tip stays this high off the floor, the blade shortened rather than drawn through it. */
const TIP_ABOVE_FLOOR = 0.03;
/** The slash's light and the view's kick settle over these. */
const SLAM_KICK_SECONDS = 0.2;
const SLASH_FLASH_SECONDS = 0.05;

/**
 * Draws U-7's plasma blade (`combo.ts`): out of its right forearm while the combo's blade is out, snapping out with a
 * flash and folding away; its light; the trail it sweeps through each blade swing; each blade blow landing, a sharp
 * cut lighter than the punch's dome; and the slam coming down with a big dome, dust and a strong shake.
 */
export class BladeEffects {
  private readonly blade: PlasmaBlade;
  private readonly trail: BladeTrail;
  private readonly snap: BladeSnap;
  private readonly flash = new THREE.Sprite(softGlow(0xffffff));
  private readonly sparks: Sparks;
  private readonly dust: DustRings;
  private readonly lightning: ForkedLightning;
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly hand: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly base: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly tip: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly inner: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly slamLight = { x: 0, y: 0, reach: 0, intensity: 0, left: 0, seconds: 1 };

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly look: PlasmaBladeLook,
    private readonly hitLook: BladeHitLook,
    private readonly slamLook: SlamLook,
    private readonly colour: number,
    private readonly chargeColour: number,
    private readonly dustColour: number,
  ) {
    const { renderer } = game;
    this.blade = new PlasmaBlade(renderer);
    this.trail = new BladeTrail(renderer, look.trail.seconds, look.trail.falloff);
    this.snap = new BladeSnap(game.state.hero.id, look.snapOut, look.foldIn, look.flash.seconds);
    this.flash.visible = false;
    renderer.add(this.flash);
    this.sparks = new Sparks(renderer);
    this.dust = new DustRings(renderer);
    const { view } = game.play;
    this.lightning = new ForkedLightning(view.lightning.strike.bind(view.lightning));
    renderer.animate({
      update: (_, frameSeconds) => {
        this.sparks.update(frameSeconds);
        this.dust.update(frameSeconds);
      },
      setAllVisible: (visible) => {
        this.dust.setAllVisible(visible);
        if (visible) return;
        this.blade.hide();
        this.trail.hide();
        this.flash.visible = false;
      },
    });
  }

  react(events: SimEvent[]): void {
    this.snap.react(events);
    const swing = swingUnderWay(this.game.state);
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if (e.name === SWING_SIGNALS.landed && isCut(e.kind)) {
        const last = e.kind === 'flurry' && swing !== null && swing.done;
        this.cut(e.x, e.y, e.dirX ?? 0, e.dirY ?? 0, e.enemyId, last ? this.hitLook.last : 1);
      } else if (e.name === COMBO_SIGNALS.slammed) this.slam(e.x, e.y, e.radius ?? 0, e.dirX ?? 0, e.dirY ?? 0);
    }
  }

  draw(frameSeconds: number): void {
    const { look, snap, game } = this;
    const { renderer, state } = game;
    snap.advance(frameSeconds);
    this.drawSlamLight(frameSeconds);
    const id = String(state.hero.id);
    const found = renderer.actorBone(id, ELBOW, this.elbow) && renderer.actorBone(id, HAND, this.hand);
    const out = snap.extension;
    if (!found || out <= 0) {
      this.blade.hide();
      this.flash.visible = false;
      this.trail.update(frameSeconds, this.colour, look.trail.brightness);
      return;
    }
    const reach = basicAttackSettings(state)?.combo?.bladeReach ?? 1;
    this.placeBlade(look.length * reach * out);
    const flash = snap.flash;
    this.blade.show(
      this.base, this.tip, look.core * (1 + flash), look.glow * (1 + flash), this.colour, Math.min(1, look.white + flash),
      look.brightness * (1 + flash * look.flash.brightness),
    );
    renderer.glow((this.base.x + this.tip.x) / 2, (this.base.y + this.tip.y) / 2, look.light.reach, this.chargeColour, look.light.intensity * out * (1 + flash));
    this.showFlash(flash);
    if (this.sweeping()) {
      const along = look.trail.from;
      this.inner.x = this.base.x + (this.tip.x - this.base.x) * along;
      this.inner.y = this.base.y + (this.tip.y - this.base.y) * along;
      this.inner.h = this.base.h + (this.tip.h - this.base.h) * along;
      this.trail.leave(this.inner, this.tip);
    }
    this.trail.update(frameSeconds, this.colour, look.trail.brightness);
  }

  /** The blade from `from` of the way up the forearm, `length` along it, or as far as the floor if that's nearer. */
  private placeBlade(length: number): void {
    const { elbow, hand, base, tip } = this;
    const dx = hand.x - elbow.x;
    const dy = hand.y - elbow.y;
    const dh = hand.h - elbow.h;
    const arm = Math.hypot(dx, dy, dh) || 1;
    base.x = elbow.x + dx * this.look.from;
    base.y = elbow.y + dy * this.look.from;
    base.h = elbow.h + dh * this.look.from;
    const down = -dh / arm;
    const reach = down > 0 ? Math.min(length, Math.max(0, base.h - TIP_ABOVE_FLOOR) / down) : length;
    tip.x = base.x + (dx / arm) * reach;
    tip.y = base.y + (dy / arm) * reach;
    tip.h = base.h + (dh / arm) * reach;
  }

  /** Whether a blade swing is sweeping through its blows now. */
  private sweeping(): boolean {
    const swing = swingUnderWay(this.game.state);
    if (!swing || !swing.hit.blade) return false;
    return swing.seconds >= swing.hit.windUp * TRAIL_WINDOW.from && swing.seconds <= lastBlowAt(swing.hit) + TRAIL_WINDOW.after;
  }

  private showFlash(flash: number): void {
    if (flash <= 0) {
      this.flash.visible = false;
      return;
    }
    const { hand, look } = this;
    this.flash.position.set(hand.x, hand.h, hand.y);
    this.flash.scale.setScalar(look.flash.size * (0.4 + 0.6 * flash));
    this.flash.material.color.set(this.chargeColour).multiplyScalar(look.flash.brightness * flash);
    this.flash.visible = true;
  }

  /**
   * A blade cutting a machine at (x, y) on its edge, the blow going along (dirX, dirY): sparks flying off along the
   * cut, arcs crackling along it, a bright slash across the machine and the machine flashing; `more` times as much for
   * a bigger blow.
   */
  private cut(x: number, y: number, dirX: number, dirY: number, enemyId: number | undefined, more: number): void {
    const { hitLook, chargeColour, colour } = this;
    const { view } = this.game.play;
    // Across the blow, the way the blade passes through.
    const acrossX = -dirY;
    const acrossY = dirX;
    const sparks = Math.round((hitLook.sparks * more) / 2);
    this.sparks.burst(x, y, CUT.height, acrossX, acrossY, sparks, chargeColour, hitLook.spread);
    this.sparks.burst(x, y, CUT.height, -acrossX, -acrossY, sparks, chargeColour, hitLook.spread);
    const half = (hitLook.slash.length * Math.sqrt(more)) / 2;
    const tilt = CUT.tilt * half;
    view.lightning.strike(
      x - acrossX * half, y - acrossY * half, CUT.height + tilt, x + acrossX * half, y + acrossY * half, CUT.height - tilt,
      0xffffff, hitLook.slash.seconds, 0, hitLook.slash.width * more,
    );
    const arcs = Math.round(hitLook.arcs * more);
    for (let k = 0; k < arcs; k++) {
      const t = (k + 0.5) / arcs - 0.5;
      const at = { x: x + acrossX * half * t * 2, y: y + acrossY * half * t * 2, h: CUT.height - tilt * t * 2 };
      this.lightning.crawl(at, 0.18, colour, CUT.arcSeconds, 1, k * 0.02);
    }
    if (enemyId !== undefined && hitLook.machineFlash > 0) view.flash(enemyId, hitLook.machineFlash * more, SLASH_FLASH_SECONDS);
    if (more > 1) view.domes.show(x, y, 0.35 * more, colour, 0.2, 1.2);
  }

  /**
   * The slam coming down at (x, y), reaching `radius` round it, along (dirX, dirY): its dome over all it hits and its
   * light, forked bolts, dust, and the view kicked and shaken.
   */
  private slam(x: number, y: number, radius: number, dirX: number, dirY: number): void {
    const look = this.slamLook;
    const power = basicAttackSettings(this.game.state)?.combo?.finisherPower ?? 1;
    const { view } = this.game.play;
    const { renderer } = this.game;
    view.domes.show(x, y, radius, this.colour, look.seconds, look.domeBrightness * power);
    const light = this.slamLight;
    light.x = x;
    light.y = y;
    light.reach = radius * 2;
    light.intensity = look.light * power;
    light.left = light.seconds = look.seconds * 1.5;
    this.lightning.burst({ x, y, h: 0.35 }, this.chargeColour, look.seconds * 0.7, Math.round(look.bolts * power), 1.3);
    this.dust.show(x, y, look.dust * power, look.dustThickness, this.dustColour, look.dustSeconds);
    renderer.kick(dirX, dirY, look.screenKick * power, SLAM_KICK_SECONDS);
    renderer.shake(look.screenShake * power);
  }

  private drawSlamLight(frameSeconds: number): void {
    const light = this.slamLight;
    if (light.left <= 0) return;
    const fade = light.left / light.seconds;
    this.game.renderer.glow(light.x, light.y, light.reach, this.colour, light.intensity * fade * fade);
    light.left -= frameSeconds;
  }
}
