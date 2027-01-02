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
 * How a hunter of a kind looks on top of its model, for the look only, in tiles and seconds:
 *
 * - `blade`: the plasma blade it wields, if it wields one, out of its right forearm from the bone `elbow` towards `hand`, from `from` of
 *   the way along it and `length` past there, drawn as U-7's is (`PlasmaBlade`): its core and glow widths, how far its
 *   core is turned to white, how bright it burns and its light; it snaps out over `snapSeconds` with a `flash` at
 *   its hand (how big, how bright on top of the blade and how long) as the hunter winds up to attack, and folds away
 *   over `foldSeconds` once it's done (`wieldsNow`), and brightens as each blow winds up (`windUp`: more
 *   brightness, more white, a wider glow and more light, at the blow).
 * - `eyes`: a glow on each of its eye lenses, one or two, at `lenses`, points in the own space of the bone that carries its head
 *   (`bone`), so they turn and tilt with its head in every clip, drawn `nearer` the camera than the lens so its face
 *   doesn't cut into them, each `size` across, red, or cyan once on U-7's side, with a little of their light on what's
 *   round it.
 *   Each blow it sweeps leaves a `swish` behind the blade, as U-7's does (`BladeSwish`), from `from` of the way into
 *   its wind-up to `after` seconds past the blow.
 * - `scan`, if it leaps: as it scans its foe before a leap, a thin fan of light from each eye, in the eyes' colour, through a level
 *   line across its foe, `width` either side of its middle, and on past it until it has gone `reach` times as far,
 *   `brightness` bright at the eye and fading to nothing along its length (`fade`, steeper the higher); it reads its foe
 *   from `top` high down to `foot` over the first `sweep` of the scan (`scanDown`), then closes in on its middle,
 *   `lockAt` high, as it locks on (`scanWidth`), fading in over the first `fadeIn` of it; with a glow on the floor under
 *   its foe (`light`). As it locks on, its eyes flash: `size` times as big, `white` of the way to white and a glow of
 *   `light` round it, easing off over `seconds`.
 * - `name`: its name, `abovePx` pixels over its health bar on screen, whatever the zoom, so the two never overlap, in
 *   its colour, or cyan once on U-7's side, at `size` pixels.
 */
export interface HunterLook {
  blade?: {
    elbow: string; hand: string; from: number; length: number; core: number; glow: number; white: number; brightness: number;
    light: { reach: number; intensity: number }; snapSeconds: number; foldSeconds: number;
    flash: { size: number; brightness: number; seconds: number };
    windUp: { brightness: number; white: number; glow: number; light: number };
    swish: SwishLook & SwishWindow;
  };
  eyes: {
    bone: string; lenses: readonly LensPoint[]; nearer: number; size: number; colour: number; allyColour: number;
    light: { radius: number; intensity: number };
  };
  scan?: {
    foot: number; top: number; width: number; lockAt: number; sweep: number; fadeIn: number; reach: number;
    brightness: number; fade: number;
    light: { radius: number; intensity: number };
    lock: { seconds: number; size: number; white: number; light: { radius: number; intensity: number } };
  };
  name: { abovePx: number; colour: string; allyColour: string; size: number };
}

/** A point in a bone's own space: across (`x`), up (`y`) and forward (`z`), in the bone's own units. */
export type LensPoint = readonly [number, number, number];

/** A hunter's blade, the flash at its hand and the swish it sweeps. */
interface BladePieces {
  blade: PlasmaBlade;
  flash: THREE.Sprite;
  swish: BladeSwish;
}

/**
 * A hunter's blade if it wields one, its eye glow and its scan if it scans, made once for a kind and kept for the next
 * hunter of that kind once its own is gone.
 */
interface Pieces {
  wielded: BladePieces | null;
  eyes: readonly THREE.Sprite[];
  /** Where each of its eyes is this frame. */
  eyeAt: readonly BeamPoint[];
  scan: ScanBeam | null;
}

/**
 * What's kept of each hunter drawn: its kind's look, its pieces, how far its blade is out, and whether it's drawn this
 * frame.
 */
interface Drawn extends Pieces {
  look: HunterLook;
  kind: string;
  snap: BladeSnap | null;
  seen: boolean;
}

/** Each of the map's axes' share of a step across the screen, the camera looking down the map's diagonal. */
const ACROSS_SCREEN = Math.SQRT1_2;

/**
 * Draws each standing hunter's own look (`HunterLook`, by its kind), its own or U-7's ally: the blade it wields, its
 * eyes and its name, with its name kept among the world's tags, which `main.ts` begins and ends each frame.
 */
export class HunterEffects {
  /** Each hunter drawn, by id, from as it first shows until it's gone. */
  private readonly drawn = new Map<number, Drawn>();
  /** Pieces no hunter is drawn with now, by the kind they were made for. */
  private readonly spare = new Map<string, Pieces[]>();
  private readonly elbow: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly hand: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly base: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly tip: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly head = new THREE.Matrix4();
  /** Screen points its name's height is found from, kept to be written into each frame. */
  private readonly low = { x: 0, y: 0 };
  private readonly high = { x: 0, y: 0 };
  private readonly lens = new THREE.Vector3();
  private readonly toCamera = new THREE.Vector3();
  private readonly lineFrom: BeamPoint = { x: 0, y: 0, h: 0 };
  private readonly lineTo: BeamPoint = { x: 0, y: 0, h: 0 };
  private readonly white = new THREE.Color(0xffffff);

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state' | 'labels' | 'project'>,
    private readonly looks: Readonly<Record<string, HunterLook>>,
    /** The blade's own colour and the colour of its light: U-7's blade's. */
    private readonly colours: { blade: number; light: number },
    private readonly names: Readonly<Record<string, string>>,
    /** How high over its feet an actor of a kind has its health bar, in tiles. */
    private readonly barHeightOf: (kind: string) => number,
  ) {}

  draw(alpha: number, frameSeconds: number): void {
    for (const d of this.drawn.values()) d.seen = false;
    const ls = currentLevel(this.game.state);
    for (const e of ls.enemies) this.drawHunter(e, alpha, frameSeconds);
    for (const a of ls.allies) this.drawHunter(a, alpha, frameSeconds);
    for (const [id, d] of this.drawn) {
      if (d.seen) continue;
      if (d.wielded) {
        d.wielded.blade.hide();
        d.wielded.flash.visible = false;
        d.wielded.swish.hide();
      }
      for (const eye of d.eyes) eye.visible = false;
      d.scan?.hide();
      const spare = this.spare.get(d.kind) ?? [];
      spare.push({ wielded: d.wielded, eyes: d.eyes, eyeAt: d.eyeAt, scan: d.scan });
      this.spare.set(d.kind, spare);
      this.drawn.delete(id);
    }
  }

  private drawHunter(e: Enemy, alpha: number, frameSeconds: number): void {
    const look = this.looks[e.kind];
    if (e.dead || !look || !hunterSettingsOf(this.game.state, e.kind)) return;
    const d = this.drawnFor(e.id, e.kind, look);
    d.seen = true;
    const x = lerp(e.prevX, e.x, alpha);
    const y = lerp(e.prevY, e.y, alpha);
    this.drawBlade(e, d, frameSeconds);
    const eyes = this.drawEyes(e, d, x, y);
    this.drawScan(e, d, eyes);
    const { name } = look;
    const text = this.names[e.kind];
    if (text) {
      const { labels, project } = this.game;
      labels.tag(project, x, y, this.nameHeight(e.kind, x, y, name.abovePx), text, e.ally ? name.allyColour : name.colour, name.size);
    }
  }

  /** How high its name goes: `abovePx` screen pixels over its health bar, at the camera's zoom now. */
  private nameHeight(kind: string, x: number, y: number, abovePx: number): number {
    const { project } = this.game;
    const bar = this.barHeightOf(kind);
    const pixelsPerTile = Math.abs(project(x, y, bar, this.low).y - project(x, y, bar + 1, this.high).y) || 1;
    return bar + abovePx / pixelsPerTile;
  }

  private drawnFor(id: number, kind: string, look: HunterLook): Drawn {
    let d = this.drawn.get(id);
    if (!d) {
      const { blade } = look;
      const snap = blade ? new BladeSnap(id, blade.snapSeconds, blade.foldSeconds, blade.flash.seconds) : null;
      d = { ...(this.spare.get(kind)?.pop() ?? this.newPieces(look)), look, kind, snap, seen: true };
      this.drawn.set(id, d);
    }
    return d;
  }

  private newPieces(look: HunterLook): Pieces {
    const { renderer } = this.game;
    const eye = () => {
      const sprite = new THREE.Sprite(softGlow(0xffffff));
      // Laid over what's behind rather than added to it, so red still reads over the white of a head.
      sprite.material.blending = THREE.NormalBlending;
      sprite.visible = false;
      renderer.add(sprite);
      return sprite;
    };
    const eyes = look.eyes.lenses.map(eye);
    return {
      wielded: look.blade ? this.newBlade(look.blade.swish) : null, eyes, eyeAt: eyes.map(() => ({ x: 0, y: 0, h: 0 })),
      scan: look.scan ? new ScanBeam(renderer, eyes.length) : null,
    };
  }

  private newBlade(swish: SwishLook): BladePieces {
    const { renderer } = this.game;
    const flash = new THREE.Sprite(softGlow(0xffffff));
    flash.visible = false;
    renderer.add(flash);
    return { blade: new PlasmaBlade(renderer), flash, swish: new BladeSwish(renderer, swish) };
  }

  /**
   * The blade out along its forearm, as far as it has snapped out, flashing as it snaps out, brighter the further its
   * blow has wound up, and the swish it leaves through each blow.
   */
  private drawBlade(e: Enemy, d: Drawn, frameSeconds: number): void {
    const { renderer } = this.game;
    const { blade } = d.look;
    const { wielded, snap } = d;
    if (!blade || !wielded || !snap) return;
    const wields = wieldsNow(e);
    if (wields && !snap.drawn) snap.snapOut();
    else if (!wields && snap.drawn) snap.foldIn();
    snap.advance(frameSeconds);
    const id = String(e.id);
    const out = snap.extension;
    if (out <= 0 || !renderer.actorBone(id, blade.elbow, this.elbow) || !renderer.actorBone(id, blade.hand, this.hand)) {
      wielded.blade.hide();
      wielded.flash.visible = false;
      wielded.swish.fade(frameSeconds, this.colours.blade);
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
    const flash = snap.flash;
    const { windUp } = blade;
    wielded.blade.show(
      base, tip, blade.core * (1 + charge * windUp.glow * 0.5 + flash), blade.glow * (1 + charge * windUp.glow + flash),
      this.colours.blade, Math.min(1, blade.white + charge * windUp.white + flash),
      blade.brightness * (1 + charge * windUp.brightness + flash * blade.flash.brightness),
    );
    renderer.glow(
      (base.x + tip.x) / 2, (base.y + tip.y) / 2, blade.light.reach, this.colours.light,
      blade.light.intensity * out * (1 + charge * windUp.light + flash),
    );
    this.showFlash(wielded.flash, blade.flash, flash);
    wielded.swish.draw(frameSeconds, this.sweeping(e, blade.swish), base, tip, this.colours.blade);
  }

  /** The blow it's sweeping its blade through now, by when its move started, if any. */
  private sweeping(e: Enemy, swish: SwishWindow): number | null {
    const at = blowAt(e);
    return at >= 0 && sweepsNow(e.move.seconds, at, swish) ? e.move.startedAt : null;
  }

  /** The burst of light at its hand as the blade snaps out, as U-7's does. */
  private showFlash(sprite: THREE.Sprite, look: { size: number; brightness: number }, flash: number): void {
    if (flash <= 0) {
      sprite.visible = false;
      return;
    }
    const { hand } = this;
    sprite.position.set(hand.x, hand.h, hand.y);
    sprite.scale.setScalar(look.size * (0.4 + 0.6 * flash));
    sprite.material.color.set(this.colours.light).multiplyScalar(look.brightness * flash);
    sprite.visible = true;
  }

  /**
   * The glow of its eyes, on its lenses wherever its head is turned, flashing as a scan locks on. Whether they're
   * drawn, their places kept in its `eyeAt`.
   */
  private drawEyes(e: Enemy, d: Drawn, x: number, y: number): boolean {
    const { renderer } = this.game;
    const { eyes, scan } = d.look;
    if (!renderer.actorBoneMatrix(String(e.id), eyes.bone, this.head)) {
      for (const eye of d.eyes) eye.visible = false;
      return false;
    }
    const colour = e.ally ? eyes.allyColour : eyes.colour;
    const lock = scan?.lock;
    const crouched = crouchedFor(e);
    const flash = lock && crouched > 0 && crouched < lock.seconds ? 1 - crouched / lock.seconds : 0;
    const toCamera = viewDirectionOf(renderer.cameraSettings, this.toCamera);
    for (let side = 0; side < d.eyes.length; side++) {
      const eye = d.eyes[side]!;
      const lens = this.lens.fromArray(eyes.lenses[side]!).applyMatrix4(this.head);
      const at = d.eyeAt[side]!;
      at.x = lens.x;
      at.y = lens.z;
      at.h = lens.y;
      // Drawn nearer the camera along the way it looks, which leaves it on the lens on screen, so the rim round the
      // lens and the face round it don't cut into the glow; a lens turned away stays hidden behind the head.
      eye.position.copy(lens).addScaledVector(toCamera, eyes.nearer);
      eye.scale.setScalar(eyes.size * (1 + ((lock?.size ?? 1) - 1) * flash));
      eye.material.color.set(colour).lerp(this.white, (lock?.white ?? 0) * flash);
      eye.visible = true;
    }
    renderer.glow(x, y, eyes.light.radius, colour, eyes.light.intensity);
    if (lock && flash > 0) renderer.glow(x, y, lock.light.radius, colour, lock.light.intensity * flash);
    return true;
  }

  /**
   * Its scan before a leap: a fan of light from each eye through a line sweeping down its foe and on past it, settling
   * on its middle.
   */
  private drawScan(e: Enemy, d: Drawn, eyesDrawn: boolean): void {
    const scan = scanOf(e);
    const look = d.look.scan;
    if (!scan || !look || !d.scan || !eyesDrawn) {
      d.scan?.hide();
      return;
    }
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
    const colour = e.ally ? d.look.eyes.allyColour : d.look.eyes.colour;
    d.scan.show(d.eyeAt, lineFrom, lineTo, look.reach, colour, strength * look.brightness, look.fade);
    this.game.renderer.glow(scan.x, scan.y, look.light.radius, colour, look.light.intensity * strength);
  }
}
