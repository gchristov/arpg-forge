import type { Game } from '../../../engine/game/game';
import { DustRings } from '../effects/dust-rings';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS } from './combo';
import { ForkedLightning } from './forked-lightning';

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

/** The view's kick settles over this. */
const SLAM_KICK_SECONDS = 0.2;

/**
 * Draws the combo's finisher (`combo.ts`) coming down: a big dome where it lands, its light, forked bolts, a wide ring
 * of dust and a strong kick and shake, once however many machines it hits. Each machine it lands on gets its own
 * impact from `SwingEffects`.
 */
export class SlamEffects {
  private readonly dust: DustRings;
  private readonly lightning: ForkedLightning;
  private readonly slamLight = { x: 0, y: 0, reach: 0, intensity: 0, left: 0, seconds: 1 };

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly look: SlamLook,
    private readonly colour: number,
    private readonly chargeColour: number,
    private readonly dustColour: number,
  ) {
    const { renderer } = game;
    this.dust = new DustRings(renderer);
    const { view } = game.play;
    this.lightning = new ForkedLightning(view.lightning.strike.bind(view.lightning));
    renderer.animate({
      update: (_, frameSeconds) => this.dust.update(frameSeconds),
      setAllVisible: (visible) => this.dust.setAllVisible(visible),
    });
  }

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'Signal' && e.name === COMBO_SIGNALS.slammed) {
        this.slam(e.x, e.y, e.radius ?? 0, e.dirX ?? 0, e.dirY ?? 0, e.scale ?? 1);
      }
    }
  }

  draw(frameSeconds: number): void {
    const light = this.slamLight;
    if (light.left <= 0) return;
    const fade = light.left / light.seconds;
    this.game.renderer.glow(light.x, light.y, light.reach, this.colour, light.intensity * fade * fade);
    light.left -= frameSeconds;
  }

  /**
   * The slam coming down at (x, y), reaching `radius` round it, along (dirX, dirY), with the finisher's `power`: its
   * dome over all it hits and its light, forked bolts, dust, and the view kicked and shaken.
   */
  private slam(x: number, y: number, radius: number, dirX: number, dirY: number, power: number): void {
    const { look } = this;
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
}
