import * as THREE from 'three';
import { lerp } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import type { ArmPoint } from '../effects/fist-glow';
import { PlasmaBlade } from '../effects/plasma-blade';
import { softGlow } from '../effects/soft-glow';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { windUpShare } from '../rules/moves/strike';
import { currentLevel, type Enemy } from '../rules/state';
import { BladeSnap } from './blade-snap';
import { hunterSettingsOf, wieldsNow } from './hunters';

/**
 * How a hunter looks on top of its model, for the look only, in tiles and seconds:
 *
 * - `blade`: the plasma blade it wields, out of its right forearm from the bone `elbow` towards `hand`, from `from` of
 *   the way along it and `length` past there, drawn as U-7's is (`PlasmaBlade`): its core and glow widths, how far its
 *   core is turned to white, how bright it burns and its light; it snaps out over `snapSeconds` with a `flash` at
 *   its hand (how big, how bright on top of the blade and how long) as the hunter winds up to attack, and folds away
 *   over `foldSeconds` once it's done (`wieldsNow`), and brightens as each blow winds up (`windUp`: more
 *   brightness, more white, a wider glow and more light, at the blow).
 * - `eyes`: a glow on each of its two eyes, `up` of the way from its head bone (`head`) to the bone at its top (`top`),
 *   `ahead` in front and `apart` from each other across its face, each `size` across, red, or cyan once on U-7's side,
 *   with a little of their light on what's round it.
 * - `name`: its name, `above` its look's height, in its colour, or cyan once on U-7's side, at `size` pixels.
 */
export interface HunterLook {
  blade: {
    elbow: string; hand: string; from: number; length: number; core: number; glow: number; white: number; brightness: number;
    light: { reach: number; intensity: number }; snapSeconds: number; foldSeconds: number;
    flash: { size: number; brightness: number; seconds: number };
    windUp: { brightness: number; white: number; glow: number; light: number };
  };
  eyes: {
    head: string; top: string; up: number; ahead: number; apart: number; size: number; colour: number; allyColour: number;
    light: { radius: number; intensity: number };
  };
  name: { above: number; colour: string; allyColour: string; size: number };
}

/** A hunter's blade, the flash at its hand and its eye glow, made once and kept for the next hunter once its own is gone. */
interface Pieces {
  blade: PlasmaBlade;
  flash: THREE.Sprite;
  eyes: readonly [THREE.Sprite, THREE.Sprite];
}

/** What's kept of each hunter drawn: its pieces, how far its blade is out, and whether it's drawn this frame. */
interface Drawn extends Pieces {
  snap: BladeSnap;
  seen: boolean;
}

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
  private readonly head: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly top: ArmPoint = { x: 0, y: 0, h: 0 };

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
      for (const eye of d.eyes) eye.visible = false;
      this.spare.push({ blade: d.blade, flash: d.flash, eyes: d.eyes });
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
    this.drawBlade(e, d);
    this.drawEyes(e, d, x, y);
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
    return { blade: new PlasmaBlade(renderer), flash, eyes };
  }

  /**
   * The blade out along its forearm, as far as it has snapped out, flashing as it snaps out, brighter the further its
   * blow has wound up.
   */
  private drawBlade(e: Enemy, d: Drawn): void {
    const { renderer } = this.game;
    const { blade } = this.look;
    const id = String(e.id);
    const out = d.snap.extension;
    if (out <= 0 || !renderer.actorBone(id, blade.elbow, this.elbow) || !renderer.actorBone(id, blade.hand, this.hand)) {
      d.blade.hide();
      d.flash.visible = false;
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

  /** The glow of its two eyes, side by side on the front of its head, the way it faces. */
  private drawEyes(e: Enemy, d: Drawn, x: number, y: number): void {
    const { renderer } = this.game;
    const { eyes } = this.look;
    const id = String(e.id);
    if (!renderer.actorBone(id, eyes.head, this.head) || !renderer.actorBone(id, eyes.top, this.top)) {
      for (const eye of d.eyes) eye.visible = false;
      return;
    }
    const facing = Math.hypot(e.facingX, e.facingY) || 1;
    const [fx, fy] = [e.facingX / facing, e.facingY / facing];
    const ex = lerp(this.head.x, this.top.x, eyes.up) + fx * eyes.ahead;
    const ey = lerp(this.head.y, this.top.y, eyes.up) + fy * eyes.ahead;
    const eh = lerp(this.head.h, this.top.h, eyes.up);
    const colour = e.ally ? eyes.allyColour : eyes.colour;
    d.eyes.forEach((eye, side) => {
      // Across its face: to one side of the way it faces, then the other.
      const across = (side === 0 ? -0.5 : 0.5) * eyes.apart;
      eye.position.set(ex - fy * across, eh, ey + fx * across);
      eye.scale.setScalar(eyes.size);
      eye.material.color.set(colour);
      eye.visible = true;
    });
    renderer.glow(x, y, eyes.light.radius, colour, eyes.light.intensity);
  }
}
