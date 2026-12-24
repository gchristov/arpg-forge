import type { Game } from '../../../engine/game/game';
import type { ArmPoint } from '../effects/fist-glow';
import { PlasmaBlade } from '../effects/plasma-blade';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import type { PlasmaBladeLook } from './blade-effects';
import { floorParts, PART_SIGNALS, type FloorPart, type PartId, type PartRules } from './parts';

/**
 * How a part lying on the floor looks, for the look only, in tiles and seconds:
 *
 * - `label`: its name over it, `height` up, in `colour` at `size` pixels.
 * - `glow`: a soft light under it through the light map, in `colour`, `radius` round, at `intensity`, swelling by
 *   `pulse` of itself `pulseHz` times a second, so it catches the eye.
 * - `fall`: as it's thrown, it falls from `height` to the floor over the time it takes to land (the rules'
 *   `settleSeconds`).
 * - `fadeSeconds`: it fades out over the last of its time on the floor (the rules' `seconds`).
 * - `blade`: the plasma blade lying flat, `length` long, `height` off the floor, at `brightness` of its own when out.
 * - `models`: the actor look each part drawn as a model lies as, such as the thrusters.
 */
export interface FloorPartLook {
  label: { height: number; colour: string; size: number };
  glow: { colour: number; radius: number; intensity: number; pulse: number; pulseHz: number };
  fall: { height: number };
  fadeSeconds: number;
  blade: { length: number; height: number; brightness: number };
  models: Partial<Record<PartId, string>>;
}

/** At most this many blades lie drawn at once. */
const MOST_BLADES = 8;
/** Each part lies turned its own way, by its id, this many radians on from the last. */
const GOLDEN_ANGLE = 2.39996;
/** A part landing flashes this big, for this long. */
const LANDING_FLASH = { radius: 0.5, seconds: 0.2 };

/**
 * Draws the parts lying on the floor (`parts.ts`) as the parts themselves, so it's clear what each is: the plasma blade
 * as it's drawn out of U-7's arm (`effects/plasma-blade.ts`), laid flat with its glow, and the thrusters as their model;
 * each with its name over it and a soft glow under it, falling in as it's thrown, flashing as it lands, and fading out
 * at the end of its time on the floor.
 */
export class PartEffects {
  private readonly blades: PlasmaBlade[];
  private readonly base: ArmPoint = { x: 0, y: 0, h: 0 };
  private readonly tip: ArmPoint = { x: 0, y: 0, h: 0 };
  private time = 0;

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly look: FloorPartLook,
    private readonly bladeLook: PlasmaBladeLook,
    private readonly names: Record<PartId, string>,
    private readonly rules: PartRules,
    private readonly colour: number,
  ) {
    const { renderer } = game;
    this.blades = Array.from({ length: MOST_BLADES }, () => new PlasmaBlade(renderer));
    renderer.animate({
      update: () => {},
      setAllVisible: (visible) => {
        if (!visible) for (const blade of this.blades) blade.hide();
      },
    });
  }

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'Signal' && e.name === PART_SIGNALS.dropped) {
        this.game.renderer.effects.flash(e.x, e.y, LANDING_FLASH.radius, this.look.glow.colour, LANDING_FLASH.seconds);
      }
    }
  }

  draw(frameSeconds: number): void {
    this.time += frameSeconds;
    const { state, labels, project, renderer } = this.game;
    const { look } = this;
    let blades = 0;
    labels.beginTags();
    for (const part of floorParts(state)) {
      if (part.levelId !== state.levelId) continue;
      const age = state.time - part.droppedAt;
      const shown = Math.min(1, Math.max(0, (this.rules.seconds - age) / look.fadeSeconds));
      const landed = this.rules.settleSeconds > 0 ? Math.min(1, age / this.rules.settleSeconds) : 1;
      const lift = look.fall.height * (1 - landed * landed);
      const angle = part.id * GOLDEN_ANGLE;
      const model = look.models[part.part];
      if (model) {
        renderer.setActor(`part-${part.id}`, model, part.x, part.y, Math.cos(angle), Math.sin(angle), { base: 'idle', flash: 0, fade: shown });
      } else if (part.part === 'plasmaBlade' && blades < MOST_BLADES) this.drawBlade(this.blades[blades++]!, part, angle, lift, shown);
      const pulse = 1 + look.glow.pulse * Math.sin(this.time * Math.PI * 2 * look.glow.pulseHz + part.id);
      renderer.glow(part.x, part.y, look.glow.radius, look.glow.colour, look.glow.intensity * pulse * shown);
      if (shown > 0) {
        labels.tag(project, part.x, part.y, look.label.height + lift, this.names[part.part], look.label.colour, look.label.size);
      }
    }
    labels.endTags();
    for (let k = blades; k < MOST_BLADES; k++) this.blades[k]!.hide();
  }

  /** The plasma blade lying flat at `part`, turned `angle` round, `lift` tiles up as it falls, `shown` of the way in. */
  private drawBlade(blade: PlasmaBlade, part: FloorPart, angle: number, lift: number, shown: number): void {
    const { base, tip, bladeLook } = this;
    const { length, height, brightness } = this.look.blade;
    const dx = (Math.cos(angle) * length) / 2;
    const dy = (Math.sin(angle) * length) / 2;
    base.x = part.x - dx;
    base.y = part.y - dy;
    tip.x = part.x + dx;
    tip.y = part.y + dy;
    base.h = tip.h = height + lift;
    blade.show(base, tip, bladeLook.core, bladeLook.glow, this.colour, bladeLook.white, bladeLook.brightness * brightness * shown);
  }
}
