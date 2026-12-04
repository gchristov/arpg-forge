import type { SimEvent } from '../rules/state';
import { SWING_SIGNALS } from './basic-attack';

/**
 * How hard a blow of U-7's basic attack lands, for the look only; each at 0 is off:
 *
 * - `burstSize`: how far the shock ring spreads, in tiles across; the flash grows with it.
 * - `burstBrightness`: how bright the flash, the ring and their light are, 1 at the colour itself.
 * - `sparks`: how many sparks fly off the machine, onwards along the blow.
 * - `arcs`: how many arcs crackle over the machine.
 * - `screenKick`: how far the view is pushed along the blow, in tiles.
 * - `jolt`: how hard the machine is rocked: pushed `JOLT.tiles` tiles along the blow and tilted `JOLT.radians` away.
 * - `machineFlash`: how much light the machine struck flashes with for an instant, white-hot well above 1.
 * - `fistGlow`: how bright U-7's fist glows as it winds up (`punch-wind-up.ts`), 1 at its look's own.
 */
export interface PunchImpactLook {
  burstSize: number;
  burstBrightness: number;
  sparks: number;
  arcs: number;
  screenKick: number;
  jolt: number;
  machineFlash: number;
  fistGlow: number;
}

/** A blow's burst stands at a fist's height, in tiles, and lasts this long. */
const BURST = { height: 0.65, seconds: 0.2 };
/** Sparks fan out up to this far each side of the blow, in radians. */
const SPARK_SPREAD = 0.9;
/**
 * Arcs crackle round the machine's middle, this high, a little wider than its body, for this long, in this many waves
 * one after another, each struck afresh somewhere else on it so they crawl over its body.
 */
const ARCS = { height: 0.55, reach: 1.3, seconds: 0.3, waves: 4 };
/** Each wave of arcs lasts this many times its share of their time, so the waves overlap. */
const ARC_OVERLAP = 1.5;
/** How long the view takes to settle after a kick. */
const KICK_SECONDS = 0.14;
/** A jolt of 1 pushes a machine this far and tilts it this far, for this long before it rights itself. */
const JOLT = { tiles: 0.12, radians: 0.35, seconds: 0.1 };
/** A struck machine's flash lasts a frame or two. */
const FLASH_SECONDS = 0.05;

/** What a blow's impact is drawn with: Unrecalled's own effects and the renderer, or a test's stand-ins. */
export interface ImpactDrawing {
  burst(x: number, y: number, height: number, size: number, brightness: number, seconds: number): void;
  sparks(x: number, y: number, height: number, dirX: number, dirY: number, count: number, spread: number): void;
  /** `count` arcs crackling round a point, `radius` tiles across, for `seconds` after waiting `delay` seconds. */
  arcs(x: number, y: number, height: number, radius: number, count: number, seconds: number, delay: number): void;
  kickView(dirX: number, dirY: number, tiles: number, seconds: number): void;
  /** Pushes the machine `id` `tiles` along (`dirX`, `dirY`), springing back, and tilts it `radians` forward. */
  jolt(id: number, dirX: number, dirY: number, tiles: number, radians: number, seconds: number): void;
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
 * Each blow of U-7's basic attack landing with weight (`basic-attack.ts`'s `swingLanded` signal, at the point struck
 * and with the way the blow went): a burst of energy where it struck, a flash and a shock ring over the ground; sparks
 * flying off onwards; arcs crawling over the machine; the view kicked along the blow; and the machine rocked away from
 * it, flashing white. The rules' knock-back slides it back, and the game's hit-stop comes with every hit.
 */
export class PunchImpact {
  constructor(private readonly look: PunchImpactLook, private readonly drawing: ImpactDrawing) {}

  react(events: readonly SimEvent[], machines: readonly Struck[]): void {
    let kicked = false;
    for (const e of events) {
      if (e.type !== 'Signal' || e.name !== SWING_SIGNALS.landed) continue;
      const dirX = e.dirX ?? 0;
      const dirY = e.dirY ?? 0;
      this.landed(e.x, e.y, dirX, dirY, machines.find((m) => m.id === e.enemyId));
      // One kick for a blow that lands on several machines at once.
      if (!kicked && this.look.screenKick > 0) this.drawing.kickView(dirX, dirY, this.look.screenKick, KICK_SECONDS);
      kicked = true;
    }
  }

  private landed(x: number, y: number, dirX: number, dirY: number, machine: Struck | undefined): void {
    const { look, drawing } = this;
    if (look.burstSize > 0 && look.burstBrightness > 0) drawing.burst(x, y, BURST.height, look.burstSize, look.burstBrightness, BURST.seconds);
    const sparks = Math.round(look.sparks);
    if (sparks > 0) drawing.sparks(x, y, BURST.height, dirX, dirY, sparks, SPARK_SPREAD);
    if (!machine) return;
    if (look.machineFlash > 0) drawing.flash(machine.id, look.machineFlash, FLASH_SECONDS);
    const arcs = Math.round(look.arcs);
    const middleX = x + dirX * machine.r;
    const middleY = y + dirY * machine.r;
    const wave = ARCS.seconds / ARCS.waves;
    for (let w = 0; arcs > 0 && w < ARCS.waves; w++) {
      drawing.arcs(middleX, middleY, ARCS.height, machine.r * ARCS.reach, arcs, wave * ARC_OVERLAP, w * wave);
    }
    if (look.jolt <= 0) return;
    // Away from the blow: back if it faces U-7, forward if hit from behind, hardly at all from the side.
    const facing = machine.facingX * dirX + machine.facingY * dirY;
    drawing.jolt(machine.id, dirX, dirY, JOLT.tiles * look.jolt, JOLT.radians * look.jolt * facing, JOLT.seconds);
  }
}
