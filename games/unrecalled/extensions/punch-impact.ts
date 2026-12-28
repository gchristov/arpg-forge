import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';
import { landsAsCut } from './combo';
import { hitLookOf, impactLookOf, type HitLook, type HitLooks } from './hit-looks';

/**
 * How hard a blow of U-7's fists lands, for the look only; each at 0 is off:
 *
 * - `domeSize`: how wide the dome of energy is where the blow struck, in tiles across.
 * - `domeBrightness`: how bright the dome and its light are, 1 at a dome's usual brightness.
 * - `strikes`: how many branching bolts strike from the dome's middle onto the machine, inside the dome.
 * - `sparks`: how many sparks fly off the machine, onwards along the blow.
 * - `arcs`: how many arcs crackle over the machine.
 * - `dust`: how thick the ring of dust kicked up round the machine's feet is, 1 at its look's own.
 * - `screenKick`: how far the view is pushed along the blow, in tiles.
 * - `screenShake`: how hard the view shakes, on top of its kick.
 * - `jolt`: how hard the machine is rocked: pushed `JOLT.tiles` tiles along the blow and tilted `JOLT.radians` away.
 * - `machineFlash`: how much light the machine struck flashes with for an instant, white-hot well above 1.
 */
export interface PunchImpactLook {
  domeSize: number;
  domeBrightness: number;
  strikes: number;
  sparks: number;
  arcs: number;
  dust: number;
  screenKick: number;
  screenShake: number;
  jolt: number;
  machineFlash: number;
}

/** The dome is quick: gone in this long. */
const DOME_SECONDS = 0.25;
/** Strikes leave the dome's middle and land on the machine's body this high, each this long after the last, crackling for about a fifth of a second. */
const STRIKES = { height: 0.5, stagger: 0.03 };
/** Sparks fly off from a fist's height, fanning out up to this far each side of the blow, in radians. */
const SPARKS = { height: 0.65, spread: 0.9 };
/**
 * Arcs crackle round the machine's middle, this high, a little wider than its body, for this long, in this many waves
 * one after another, each struck afresh somewhere else on it so they crawl over its body.
 */
const ARCS = { height: 0.55, reach: 1.3, seconds: 0.3, waves: 4 };
/** Each wave of arcs lasts this many times its share of their time, so the waves overlap. */
const ARC_OVERLAP = 1.5;
/** The dust spreads to this many times the machine's width round its feet, over this long. */
const DUST = { spread: 2.6, seconds: 0.55 };
/** How long the view takes to settle after a kick; Link's kick settles the same way. */
export const KICK_SECONDS = 0.14;
/** A jolt of 1 pushes a machine this far and tilts it this far, for this long before it rights itself; Link's too. */
export const JOLT = { tiles: 0.12, radians: 0.35, seconds: 0.1 } as const;
/** A turn of 1 twists a machine this far round, in radians. */
export const TURN_RADIANS = 0.6;
/** A struck machine's flash lasts a frame or two. */
const FLASH_SECONDS = 0.05;
/** A spent jab lands uncharged, so dull: no dome and no electricity, and the rest of a jab's impact at this share. */
const SPENT_SHARE = 0.25;

/** What a blow's impact is drawn with: Unrecalled's own effects and the renderer, or a test's stand-ins. */
export interface ImpactDrawing {
  /** A dome of energy, `size` tiles across, at `brightness`, for `seconds`, with its light. */
  dome(x: number, y: number, size: number, brightness: number, seconds: number): void;
  /**
   * A branching bolt, after waiting `delay` seconds: from the middle of the dome at (x, y), `radius`
   * tiles across and `height` tiles up, onto the machine's body round (toX, toY), kept inside the dome.
   */
  strike(x: number, y: number, height: number, radius: number, toX: number, toY: number, delay: number): void;
  sparks(x: number, y: number, height: number, dirX: number, dirY: number, count: number, spread: number): void;
  /** `count` arcs crackling round a point, `radius` tiles across, for `seconds` after waiting `delay` seconds. */
  arcs(x: number, y: number, height: number, radius: number, count: number, seconds: number, delay: number): void;
  /** A ring of dust spreading to `size` tiles across round a point on the ground, `thickness` thick, over `seconds`. */
  dust(x: number, y: number, size: number, thickness: number, seconds: number): void;
  kickView(dirX: number, dirY: number, tiles: number, seconds: number): void;
  shakeView(amount: number): void;
  /** Pushes the machine `id` `tiles` along (`dirX`, `dirY`), springing back, and tilts it `radians` forward. */
  jolt(id: number, dirX: number, dirY: number, tiles: number, radians: number, seconds: number): void;
  /**
   * Twists the machine `id` `radians` round, easing back over `seconds`: above 0 the way that turns its front to its
   * left, below 0 to its right.
   */
  turn(id: number, radians: number, seconds: number): void;
  /** Adds `glow` light to the machine `id`'s colours for `seconds`. */
  flash(id: number, glow: number, seconds: number): void;
}

/** A machine a blow can land on: where it faces and how big it is. */
export interface Struck {
  id: number;
  facingX: number;
  facingY: number;
  r: number;
}

/**
 * Each blow of U-7's basic attack landing with a burst of energy (`basic-attack.ts`'s `swingLanded` signal, at the point
 * struck and with the way the blow went), each hit of the combo by its own look over the base one (`hit-looks.ts`): a
 * dome of energy where it struck; its branching bolts striking from the dome's middle onto the machine, inside the
 * dome; sparks flying off onwards; arcs crawling over the machine; dust kicked up round its feet; the view kicked along
 * the blow and shaken; and the machine rocked by the hit's reaction, flashing white. The rules' knock-back slides it
 * back. A hit that lands over an area (`areaHits`, the slam) has its dome, dust, kick and shake drawn once where it
 * lands, by its own effects, so here only each machine's bolts, sparks, arcs, flash and reaction. A spent jab lands
 * small and dull (`SPENT_SHARE`), with no dome, bolts or arcs. A blow of the blade,
 * the slam brought down with it among them, lands as a cut of its own (`blade-effects.ts`).
 */
export class PunchImpact {
  /** The largest kick of the blows being drawn, kept between them rather than made anew each frame. */
  private readonly kick = { dirX: 0, dirY: 0, tiles: 0 };

  constructor(
    private readonly base: PunchImpactLook,
    private readonly hits: HitLooks,
    private readonly drawing: ImpactDrawing,
    private readonly areaHits: readonly string[] = ['slam'],
  ) {}

  /**
   * Draws each blow landing in `events`; the view is kicked and shaken once for them all, by the largest kick (along
   * its own blow) and the largest shake among them, such as for a blow that lands on several machines at once.
   */
  react(events: readonly SimEvent[], machines: readonly Struck[]): void {
    const kick = this.kick;
    kick.tiles = 0;
    let shake = 0;
    for (const e of events) {
      if (e.type !== 'Signal' || e.name !== SWING_SIGNALS.landed || landsAsCut(e)) continue;
      const hit = hitLookOf(this.hits, e.kind);
      const look = impactLookOf(this.base, hit);
      if (this.areaHits.includes(e.kind ?? 'punch')) Object.assign(look, { domeSize: 0, dust: 0, screenKick: 0, screenShake: 0 });
      if (e.spent) dull(look);
      const dirX = e.dirX ?? 0;
      const dirY = e.dirY ?? 0;
      this.landed(look, hit, e.x, e.y, dirX, dirY, machines.find((m) => m.id === e.enemyId));
      if (look.screenKick > kick.tiles) Object.assign(kick, { dirX, dirY, tiles: look.screenKick });
      shake = Math.max(shake, look.screenShake);
    }
    if (kick.tiles > 0) this.drawing.kickView(kick.dirX, kick.dirY, kick.tiles, KICK_SECONDS);
    if (shake > 0) this.drawing.shakeView(shake);
  }

  private landed(look: PunchImpactLook, hit: HitLook, x: number, y: number, dirX: number, dirY: number, machine: Struck | undefined): void {
    const { drawing } = this;
    // The dome bursts from the machine's middle, where the blow drives in, rather than at its edge by U-7.
    const middleX = machine ? x + dirX * machine.r : x;
    const middleY = machine ? y + dirY * machine.r : y;
    if (look.domeSize > 0 && look.domeBrightness > 0) drawing.dome(middleX, middleY, look.domeSize, look.domeBrightness, DOME_SECONDS);
    const sparks = Math.round(look.sparks);
    if (sparks > 0) drawing.sparks(x, y, SPARKS.height, dirX, dirY, sparks, SPARKS.spread);
    if (!machine) return;
    if (look.machineFlash > 0) drawing.flash(machine.id, look.machineFlash, FLASH_SECONDS);
    const strikes = Math.round(look.strikes);
    const domeRadius = Math.max(look.domeSize / 2, machine.r);
    for (let k = 0; k < strikes; k++) drawing.strike(x, y, STRIKES.height, domeRadius, middleX, middleY, k * STRIKES.stagger);
    const arcs = Math.round(look.arcs);
    const wave = ARCS.seconds / ARCS.waves;
    for (let w = 0; arcs > 0 && w < ARCS.waves; w++) {
      drawing.arcs(middleX, middleY, ARCS.height, machine.r * ARCS.reach, arcs, wave * ARC_OVERLAP, w * wave);
    }
    if (look.dust > 0) drawing.dust(middleX, middleY, machine.r * 2 * DUST.spread, look.dust, DUST.seconds);
    if (look.jolt > 0) this.rock(machine, hit, look.jolt, dirX, dirY);
  }

  /** The machine rocked by the hit's reaction, `strength` strong, from a blow along (`dirX`, `dirY`). */
  private rock(machine: Struck, hit: HitLook, strength: number, dirX: number, dirY: number): void {
    const { drawing } = this;
    const facing = machine.facingX * dirX + machine.facingY * dirY;
    const tiles = JOLT.tiles * strength;
    const seconds = hit.reactionSeconds;
    switch (hit.reaction) {
      case 'flinch':
        // Away from the blow: back if it faces U-7, forward if hit from behind, hardly at all from the side.
        drawing.jolt(machine.id, dirX, dirY, tiles, JOLT.radians * strength * facing, seconds);
        break;
      case 'turn':
        drawing.jolt(machine.id, dirX, dirY, tiles, 0, seconds);
        // A right hook sweeps across from U-7's right to its left, twisting the machine the same way round whichever
        // way it faces: its side towards U-7 carried to U-7's left, a turn below 0.
        drawing.turn(machine.id, -TURN_RADIANS * strength, seconds);
        break;
      case 'stagger':
        // Always all the way: back, or forward if hit from behind.
        drawing.jolt(machine.id, dirX, dirY, tiles, JOLT.radians * strength * (facing > 0 ? 1 : -1), seconds);
        break;
    }
  }
}

/** `look` made a spent jab's: no dome, bolts or arcs, and its sparks, dust, kick, shake, jolt and flash at `SPENT_SHARE`. */
function dull(look: PunchImpactLook): void {
  look.domeSize = 0;
  look.strikes = 0;
  look.arcs = 0;
  look.sparks *= SPENT_SHARE;
  look.dust *= SPENT_SHARE;
  look.screenKick *= SPENT_SHARE;
  look.screenShake *= SPENT_SHARE;
  look.jolt *= SPENT_SHARE;
  look.machineFlash *= SPENT_SHARE;
}
