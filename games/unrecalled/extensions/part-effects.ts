import type { Game } from '../../../engine/game/game';
import { CannonShapes, type CannonLook } from '../effects/cannon-shapes';
import { EmitterHilt, type HiltLook } from '../effects/emitter-hilt';
import type { ArmPoint } from '../effects/fist-glow';
import { LootBeam, type LootBeamShape } from '../effects/loot-beam';
import { PlasmaBlade } from '../effects/plasma-blade';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import type { PlasmaBladeLook } from './blade-effects';
import { floorPartPose, type FloorPartMotion, type FloorPartPose } from './floor-part-pose';
import { FloorPlatings, type FloorPlatingLook } from './floor-plating';
import { floorParts, PART_SIGNALS, type FloorPart, type PartId, type PartRules } from './parts';
import { PLATING_SIGNALS } from './plating';

/**
 * How a part lying on the floor looks, for the look only, in tiles and seconds, read each frame so it can be tuned
 * live; it hovers, bobs, spins, falls in and fades out by its `FloorPartMotion`, and:
 *
 * - `colours`: each part's own colour, for its beam, ring, glow and the burst as it's picked up.
 * - `label`: its name over it, `height` above it, in `colour` at `size` pixels.
 * - `glow`: a soft light under it through the light map, `radius` round, at `intensity`, swelling by `pulse` of itself
 *   `pulseHz` times a second, so it catches the eye.
 * - `beam`: the ring under it and the beam of light rising from it (`effects/loot-beam.ts`), at `brightness`.
 * - `blade`: the plasma blade drawn as a weapon: a hilt `hilt` long (`hiltLook`) with the blade `length` long coming out
 *   of it, leant `tilt` radians off upright, at `brightness` of its own when out.
 * - `pickup`: as it's picked up, or used up making worn plating whole, a flash `flash` round for `seconds` where it
 *   was, and `sparks` thrown off.
 * - `models`: the actor look each part drawn as a model floats as, such as the thrusters.
 * - `plating`: plating drawn as a plate of armour (`floor-plating.ts`).
 * - `cannon`: the EMP cannon drawn as the game's own cannon (`effects/cannon-shapes.ts`), level, its middle `height`
 *   over where it hovers.
 */
export interface FloorPartLook extends FloorPartMotion {
  colours: Record<PartId, number>;
  label: { height: number; colour: string; size: number };
  glow: { radius: number; intensity: number; pulse: number; pulseHz: number };
  beam: LootBeamShape & { brightness: number };
  blade: { length: number; hilt: number; tilt: number; brightness: number };
  hiltLook: HiltLook;
  pickup: { flash: number; seconds: number; sparks: number };
  models: Partial<Record<PartId, string>>;
  plating: FloorPlatingLook;
  cannon: CannonLook & { height: number };
}

/** A part landing flashes this big, for this long. */
const LANDING_FLASH = { radius: 0.5, seconds: 0.2 };

/**
 * Draws the parts lying on the floor (`parts.ts`) as items to pick up, Diablo's way: each part itself, hovering, bobbing
 * and slowly spinning over a glowing ring with a beam of light rising from it in its colour, its name over it and a soft
 * light under it; the plasma blade as a weapon, its glowing blade coming out of a hilt, the thrusters as their model,
 * plating as a plate of armour, and the EMP cannon as a cannon. Each falls in as it's thrown, flashes as it lands, bursts as it's picked up, and
 * fades out at the end of its time on the floor.
 */
export class PartEffects {
  private readonly beams: LootBeam[];
  private readonly hilts: EmitterHilt[];
  private readonly blades: PlasmaBlade[];
  private readonly platings: FloorPlatings;
  private readonly cannons: CannonShapes;
  private readonly sparks: Sparks;
  private readonly pose: FloorPartPose = { height: 0, turn: 0, shown: 0 };
  private readonly base: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly emitter: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly tip: ArmPoint = { x: 0, y: 0, h: 0 };
  private time = 0;

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state' | 'labels' | 'project'>,
    private readonly look: FloorPartLook,
    private readonly bladeLook: PlasmaBladeLook,
    private readonly names: Record<PartId, string>,
    private readonly rules: PartRules,
  ) {
    const { renderer } = game;
    this.beams = Array.from({ length: rules.most }, () => new LootBeam(renderer));
    this.hilts = Array.from({ length: rules.most }, () => new EmitterHilt(renderer, look.hiltLook));
    this.blades = Array.from({ length: rules.most }, () => new PlasmaBlade(renderer));
    this.sparks = new Sparks(renderer);
    this.platings = new FloorPlatings(renderer, rules.most, look.plating);
    this.cannons = new CannonShapes(renderer, rules.most, look.cannon);
    renderer.animate({
      update: () => {},
      setAllVisible: (visible) => {
        for (const beam of this.beams) beam.setVisible(visible);
        for (const hilt of this.hilts) hilt.setVisible(visible);
        this.platings.setAllVisible(visible);
        this.cannons.setAllVisible(visible);
        if (!visible) for (const blade of this.blades) blade.hide();
      },
    });
  }

  react(events: SimEvent[]): void {
    const { look } = this;
    const { effects } = this.game.renderer;
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      const colour = look.colours[e.kind as PartId];
      if (colour === undefined) continue;
      if (e.name === PART_SIGNALS.dropped) effects.flash(e.x, e.y, LANDING_FLASH.radius, colour, LANDING_FLASH.seconds);
      if (e.name === PART_SIGNALS.worn || e.name === PLATING_SIGNALS.restored) {
        effects.flash(e.x, e.y, look.pickup.flash, colour, look.pickup.seconds);
        this.sparks.burst(e.x, e.y, look.hover.height + 0.2, 1, 0, look.pickup.sparks, colour, Math.PI);
      }
    }
  }

  draw(frameSeconds: number): void {
    this.time += frameSeconds;
    this.sparks.update(frameSeconds);
    const { state, labels, project, renderer } = this.game;
    const { look, pose } = this;
    let drawn = 0;
    let blades = 0;
    let platings = 0;
    let cannons = 0;
    labels.beginTags();
    for (const part of floorParts(state)) {
      if (part.levelId !== state.levelId || drawn >= this.rules.most) continue;
      floorPartPose(part, state.time, this.time, look, this.rules, pose);
      const colour = look.colours[part.part];
      this.beams[drawn++]!.show(part.x, part.y, look.beam, colour, look.beam.brightness * pose.shown);
      const model = look.models[part.part];
      if (model) {
        renderer.setActor(`part-${part.id}`, model, part.x, part.y, Math.cos(pose.turn), Math.sin(pose.turn), {
          base: 'idle', flash: 0, fade: pose.shown, lift: pose.height,
        });
      } else if (part.part === 'plasmaBlade') this.drawBlade(blades++, part, colour);
      else if (part.part === 'plating') {
        this.platings.show(platings++, part.x, part.y, pose.height, pose.turn, pose.shown, colour, look.plating);
      } else if (part.part === 'empCannon') this.drawCannon(cannons++, part);
      const pulse = 1 + look.glow.pulse * Math.sin(this.time * Math.PI * 2 * look.glow.pulseHz + part.id);
      renderer.glow(part.x, part.y, look.glow.radius, colour, look.glow.intensity * pulse * pose.shown);
      if (pose.shown > 0) {
        labels.tag(project, part.x, part.y, look.label.height + pose.height, this.names[part.part], look.label.colour, look.label.size);
      }
    }
    labels.endTags();
    for (let k = drawn; k < this.rules.most; k++) this.beams[k]!.setVisible(false);
    this.platings.hideFrom(platings);
    this.cannons.hideFrom(cannons);
    for (let k = blades; k < this.rules.most; k++) {
      this.hilts[k]!.setVisible(false);
      this.blades[k]!.hide();
    }
  }

  /** The EMP cannon at `part`, level, turning about its middle as its pose says. */
  private drawCannon(k: number, part: FloorPart): void {
    const { pose } = this;
    const { cannon } = this.look;
    const dirX = Math.cos(pose.turn);
    const dirY = Math.sin(pose.turn);
    const half = cannon.length / 2;
    this.cannons.show(k, part.x - dirX * half, part.y - dirY * half, pose.height + cannon.height, dirX, dirY, 0, pose.shown, cannon);
  }

  /** The plasma blade at `part` as a weapon, its hilt at the bottom, leant over and turned as its pose says. */
  private drawBlade(k: number, part: FloorPart, colour: number): void {
    const { base, emitter, tip, bladeLook, pose } = this;
    const { length, hilt, tilt, brightness } = this.look.blade;
    const out = Math.sin(tilt);
    const wayX = out * Math.cos(pose.turn);
    const wayY = out * Math.sin(pose.turn);
    const up = Math.cos(tilt);
    const whole = hilt + length;
    // It turns about its middle, so it spins in place rather than swinging round its hilt.
    base.x = part.x - (wayX * whole) / 2;
    base.y = part.y - (wayY * whole) / 2;
    base.h = pose.height;
    at(emitter, base, wayX, wayY, up, hilt);
    at(tip, base, wayX, wayY, up, whole);
    this.hilts[k]!.show(base, emitter, colour, bladeLook.brightness * brightness, pose.shown);
    this.blades[k]!.show(emitter, tip, bladeLook.core, bladeLook.glow, colour, bladeLook.white, bladeLook.brightness * brightness * pose.shown);
  }
}

/** `out` set `distance` along the way (`wayX`, `wayY` along the ground, `up`) from `from`. */
function at(out: ArmPoint, from: ArmPoint, wayX: number, wayY: number, up: number, distance: number): void {
  out.x = from.x + wayX * distance;
  out.y = from.y + wayY * distance;
  out.h = from.h + up * distance;
}
