import * as THREE from 'three';
import { lerp } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import { viewDirectionOf } from '../../../engine/render/camera-lens';
import type { ArmPoint } from '../effects/fist-glow';
import { BladeSwish, sweepsNow, type SwishLook, type SwishWindow } from '../effects/blade-swish';
import { PlasmaBlade } from '../effects/plasma-blade';
import { ScanBeam, scanDown, scanStrength, scanWidth, type BeamPoint } from '../effects/scan-beam';
import { softGlow } from '../effects/soft-glow';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { blowAt, windUpShare } from '../rules/moves/strike';
import { currentLevel, type Enemy } from '../rules/state';
import { BladeSnap } from './blade-snap';
import { hunterSettingsOf, wieldsNow } from './hunters';
import { crouchedFor, scanOf } from './leap';

/**
 * How a hunter looks on top of its model, for the look only, in tiles and seconds:
 *
 * - `blade`: the plasma blade it wields, out of its right forearm from the bone `elbow` towards `hand`, from `from` of
 *   the way along it and `length` past there, drawn as U-7's is (`PlasmaBlade`): its core and glow widths, how far its
 *   core is turned to white, how bright it burns and its light; it snaps out over `snapSeconds` with a `flash` at
 *   its hand (how big, how bright on top of the blade and how long) as the hunter winds up to attack, and folds away
 *   over `foldSeconds` once it's done (`wieldsNow`), and brightens as each blow winds up (`windUp`: more
 *   brightness, more white, a wider glow and more light, at the blow).
 * - `eyes`: a glow on each of its two eye lenses, at `lenses`, points in the own space of the bone that carries its head
 *   (`bone`), so they turn and tilt with its head in every clip, drawn `nearer` the camera than the lens so its face
 *   doesn't cut into them, each `size` across, red, or cyan once on U-7's side, with a little of their light on what's
 *   round it.
 *   Each blow it sweeps leaves a `swish` behind the blade, as U-7's does (`BladeSwish`), from `from` of the way into
 *   its wind-up to `after` seconds past the blow.
 * - `scan`: as it scans its foe before a leap, a thin fan of light from each eye, in the eyes' colour, through a level
 *   line across its foe, `width` either side of its middle, and on past it until it has gone `reach` times as far,
 *   `brightness` bright at the eye and fading to nothing along its length (`fade`, steeper the higher); it reads its foe
 *   from `top` high down to `foot` over the first `sweep` of the scan (`scanDown`), then closes in on its middle,
 *   `lockAt` high, as it locks on (`scanWidth`), fading in over the first `fadeIn` of it; with a glow on the floor under
 *   its foe (`light`). As it locks on, its eyes flash: `size` times as big, `white` of the way to white and a glow of
 *   `light` round it, easing off over `seconds`.
 * - `name`: its name, `above` its look's height, in its colour, or cyan once on U-7's side, at `size` pixels.
 */
export interface HunterLook {
  blade: {
    elbow: string; hand: string; from: number; length: number; core: number; glow: number; white: number; brightness: number;
    light: { reach: number; intensity: number }; snapSeconds: number; foldSeconds: number;
    flash: { size: number; brightness: number; seconds: number };
    windUp: { brightness: number; white: number; glow: number; light: number };
    swish: SwishLook & SwishWindow;
  };
  eyes: {
    bone: string; lenses: readonly [LensPoint, LensPoint]; nearer: number; size: number; colour: number; allyColour: number;
    light: { radius: number; intensity: number };
  };
  scan: {
    foot: number; top: number; width: number; lockAt: number; sweep: number; fadeIn: number; reach: number;
    brightness: number; fade: number;
    light: { radius: number; intensity: number };
    lock: { seconds: number; size: number; white: number; light: { radius: number; intensity: number } };
  };
  name: { above: number; colour: string; allyColour: string; size: number };
}

/** A point in a bone's own space: across (`x`), up (`y`) and forward (`z`), in the bone's own units. */
export type LensPoint = readonly [number, number, number];

/**
 * A hunter's blade, the flash at its hand, the swish it sweeps, its eye glow and its scan, made once and kept for the
 * next hunter once its own is gone.
 */
interface Pieces {
  blade: PlasmaBlade;
  flash: THREE.Sprite;
  swish: BladeSwish;
  eyes: readonly [THREE.Sprite, THREE.Sprite];
  scan: ScanBeam;
}

/** What's kept of each hunter drawn: its pieces, how far its blade is out, and whether it's drawn this frame. */
interface Drawn extends Pieces {
  snap: BladeSnap;
  seen: boolean;
}

/** Each of the map's axes' share of a step across the screen, the camera looking down the map's diagonal. */
const ACROSS_SCREEN = Math.SQRT1_2;

/**
 * Draws each standing hunter's own look (`HunterLook`), its own or U-7's ally: the part it wields, its eyes and its
 * name, with its name kept among the world's tags, which `main.ts` begins and ends each frame.
 */
export class HunterEffects {
  /** Each hunter drawn, by id, from as it first shows until it's gone. */
  private readonly drawn = new Map<number, Drawn>();
  /** Pieces no hunter is drawn with now. */
  private readonly spare: Pieces[] = [];
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly hand: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly base: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly tip: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly head = new THREE.Matrix4();
  private readonly lens = new THREE.Vector3();
  private readonly toCamera = new THREE.Vector3();
  private readonly eyeAt: readonly [BeamPoint, BeamPoint] = [{ x: 0, y: 0, h: 0 }, { x: 0, y: 0, h: 0 }];
  private readonly lineFrom: BeamPoint = { x: 0, y: 0, h: 0 };
  private readonly lineTo: BeamPoint = { x: 0, y: 0, h: 0 };
  private readonly white = new THREE.Color(0xffffff);

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state' | 'labels' | 'project'>,
    private readonly look: HunterLook,
    /** The blade's own colour and the colour of its light: U-7's blade's. */
    private readonly colours: { blade: number; light: number },
    private readonly names: Readonly<Record<string, string>>,
    /** How tall an actor of a kind stands, from its look. */
    private readonly heightOf: (kind: string) => number,
  ) {}

  draw(alpha: number, frameSeconds: number): void {
    for (const d of this.drawn.values()) d.seen = false;
    const ls = currentLevel(this.game.state);
    for (const e of ls.enemies) this.drawHunter(e, alpha, frameSeconds);
    for (const a of ls.allies) this.drawHunter(a, alpha, frameSeconds);
    for (const [id, d] of this.drawn) {
      if (d.seen) continue;
      d.blade.hide();
      d.flash.visible = false;
      d.swish.hide();
      for (const eye of d.eyes) eye.visible = false;
      d.scan.hide();
      this.spare.push({ blade: d.blade, flash: d.flash, swish: d.swish, eyes: d.eyes, scan: d.scan });
      this.drawn.delete(id);
    }
  }

  private drawHunter(e: Enemy, alpha: number, frameSeconds: number): void {
    if (e.dead || !hunterSettingsOf(this.game.state, e.kind)) return;
    const d = this.drawnFor(e.id);
    d.seen = true;
    const x = lerp(e.prevX, e.x, alpha);
    const y = lerp(e.prevY, e.y, alpha);
    const wields = wieldsNow(e);
    if (wields && !d.snap.drawn) d.snap.snapOut();
    else if (!wields && d.snap.drawn) d.snap.foldIn();
    d.snap.advance(frameSeconds);
    this.drawBlade(e, d, frameSeconds);
    const eyes = this.drawEyes(e, d, x, y);
    this.drawScan(e, d, eyes);
    const { name } = this.look;
    const text = this.names[e.kind];
    if (text) {
      const { labels, project } = this.game;
      labels.tag(project, x, y, this.heightOf(e.kind) + name.above, text, e.ally ? name.allyColour : name.colour, name.size);
    }
  }

  private drawnFor(id: number): Drawn {
    let d = this.drawn.get(id);
    if (!d) {
      const { snapSeconds, foldSeconds, flash } = this.look.blade;
      d = { ...(this.spare.pop() ?? this.newPieces()), snap: new BladeSnap(id, snapSeconds, foldSeconds, flash.seconds), seen: true };
      this.drawn.set(id, d);
    }
    return d;
  }

  private newPieces(): Pieces {
    const { renderer } = this.game;
    const eye = () => {
      const sprite = new THREE.Sprite(softGlow(0xffffff));
      // Laid over what's behind rather than added to it, so red still reads over the white of a head.
      sprite.material.blending = THREE.NormalBlending;
      sprite.visible = false;
      renderer.add(sprite);
      return sprite;
    };
    const eyes = [eye(), eye()] as const;
    const flash = new THREE.Sprite(softGlow(0xffffff));
    flash.visible = false;
    renderer.add(flash);
    return {
      blade: new PlasmaBlade(renderer), flash, swish: new BladeSwish(renderer, this.look.blade.swish), eyes,
      scan: new ScanBeam(renderer, eyes.length),
    };
  }

  /**
   * The blade out along its forearm, as far as it has snapped out, flashing as it snaps out, brighter the further its
   * blow has wound up, and the swish it leaves through each blow.
   */
  private drawBlade(e: Enemy, d: Drawn, frameSeconds: number): void {
    const { renderer } = this.game;
    const { blade } = this.look;
    const id = String(e.id);
    const out = d.snap.extension;
    if (out <= 0 || !renderer.actorBone(id, blade.elbow, this.elbow) || !renderer.actorBone(id, blade.hand, this.hand)) {
      d.blade.hide();
      d.flash.visible = false;
      d.swish.fade(frameSeconds, this.colours.blade);
      return;
    }
    const { elbow, hand, base, tip } = this;
    const dx = hand.x - elbow.x;
    const dy = hand.y - elbow.y;
    const dh = hand.h - elbow.h;
    const arm = Math.hypot(dx, dy, dh) || 1;
    base.x = elbow.x + dx * blade.from;
    base.y = elbow.y + dy * blade.from;
    base.h = elbow.h + dh * blade.from;
    const reach = (arm * (1 - blade.from) + blade.length) * out;
    tip.x = base.x + (dx / arm) * reach;
    tip.y = base.y + (dy / arm) * reach;
    tip.h = Math.max(0.03, base.h + (dh / arm) * reach);
    const charge = Math.max(0, windUpShare(e));
    const flash = d.snap.flash;
    const { windUp } = blade;
    d.blade.show(
      base, tip, blade.core * (1 + charge * windUp.glow * 0.5 + flash), blade.glow * (1 + charge * windUp.glow + flash),
      this.colours.blade, Math.min(1, blade.white + charge * windUp.white + flash),
      blade.brightness * (1 + charge * windUp.brightness + flash * blade.flash.brightness),
    );
    renderer.glow(
      (base.x + tip.x) / 2, (base.y + tip.y) / 2, blade.light.reach, this.colours.light,
      blade.light.intensity * out * (1 + charge * windUp.light + flash),
    );
    this.showFlash(d, flash);
    d.swish.draw(frameSeconds, this.sweeping(e), base, tip, this.colours.blade);
  }

  /** The blow it's sweeping its blade through now, by when its move started, if any. */
  private sweeping(e: Enemy): number | null {
    const at = blowAt(e);
    return at >= 0 && sweepsNow(e.move.seconds, at, this.look.blade.swish) ? e.move.startedAt : null;
  }

  /** The burst of light at its hand as the blade snaps out, as U-7's does. */
  private showFlash(d: Drawn, flash: number): void {
    if (flash <= 0) {
      d.flash.visible = false;
      return;
    }
    const { hand } = this;
    const look = this.look.blade.flash;
    d.flash.position.set(hand.x, hand.h, hand.y);
    d.flash.scale.setScalar(look.size * (0.4 + 0.6 * flash));
    d.flash.material.color.set(this.colours.light).multiplyScalar(look.brightness * flash);
    d.flash.visible = true;
  }

  /**
   * The glow of its two eyes, on its lenses wherever its head is turned, flashing as a scan locks on. Whether they're
   * drawn, their places kept in `eyeAt`.
   */
  private drawEyes(e: Enemy, d: Drawn, x: number, y: number): boolean {
    const { renderer } = this.game;
    const { eyes } = this.look;
    if (!renderer.actorBoneMatrix(String(e.id), eyes.bone, this.head)) {
      for (const eye of d.eyes) eye.visible = false;
      return false;
    }
    const colour = e.ally ? eyes.allyColour : eyes.colour;
    const { lock } = this.look.scan;
    const crouched = crouchedFor(e);
    const flash = crouched > 0 && crouched < lock.seconds ? 1 - crouched / lock.seconds : 0;
    const toCamera = viewDirectionOf(renderer.cameraSettings, this.toCamera);
    for (let side = 0; side < d.eyes.length; side++) {
      const eye = d.eyes[side]!;
      const lens = this.lens.fromArray(eyes.lenses[side]!).applyMatrix4(this.head);
      const at = this.eyeAt[side]!;
      at.x = lens.x;
      at.y = lens.z;
      at.h = lens.y;
      // Drawn nearer the camera along the way it looks, which leaves it on the lens on screen, so the rim round the
      // lens and the face round it don't cut into the glow; a lens turned away stays hidden behind the head.
      eye.position.copy(lens).addScaledVector(toCamera, eyes.nearer);
      eye.scale.setScalar(eyes.size * (1 + (lock.size - 1) * flash));
      eye.material.color.set(colour).lerp(this.white, lock.white * flash);
      eye.visible = true;
    }
    renderer.glow(x, y, eyes.light.radius, colour, eyes.light.intensity);
    if (flash > 0) renderer.glow(x, y, lock.light.radius, colour, lock.light.intensity * flash);
    return true;
  }

  /**
   * Its scan before a leap: a fan of light from each eye through a line sweeping down its foe and on past it, settling
   * on its middle.
   */
  private drawScan(e: Enemy, d: Drawn, eyesDrawn: boolean): void {
    const scan = scanOf(e);
    if (!scan || !eyesDrawn) {
      d.scan.hide();
      return;
    }
    const look = this.look.scan;
    // Down its foe from head to foot, then in to its middle as it locks on.
    const down = scanDown(scan.progress, look.sweep);
    const closing = scanWidth(scan.progress, look.sweep);
    const h = closing < 1 ? lerp(look.lockAt, look.foot, closing) : lerp(look.top, look.foot, down);
    const half = look.width * closing;
    const { lineFrom, lineTo } = this;
    // Level and across the screen, whichever way the beam comes from: the camera looks down the map's diagonal, so
    // across the screen is along the other diagonal, and the line reads as sweeping down its foe's body.
    lineFrom.x = scan.x - ACROSS_SCREEN * half;
    lineFrom.y = scan.y + ACROSS_SCREEN * half;
    lineTo.x = scan.x + ACROSS_SCREEN * half;
    lineTo.y = scan.y - ACROSS_SCREEN * half;
    lineFrom.h = lineTo.h = h;
    const strength = scanStrength(scan.progress, look.fadeIn);
    const colour = e.ally ? this.look.eyes.allyColour : this.look.eyes.colour;
    d.scan.show(this.eyeAt, lineFrom, lineTo, look.reach, colour, strength * look.brightness, look.fade);
    this.game.renderer.glow(scan.x, scan.y, look.light.radius, colour, look.light.intensity * strength);
  }
}
