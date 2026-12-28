import type { Game } from '../../../engine/game/game';
import { VapourPuffs } from '../effects/vapour-puffs';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { energyShare, overheated } from './energy';
import type { heroHeat } from './hero-heat';

/**
 * The vapour U-7 vents while it's overheated, for the look only; read each frame, so it can be tuned live: a puff every
 * `every` seconds from one of its `bones` after another, such as its back and shoulders, `size` tiles across to start
 * with, rising `rise` tiles a second for `seconds`, in `colour` at `opacity`.
 */
export interface VapourLook {
  bones: string[];
  every: number;
  size: number;
  rise: number;
  seconds: number;
  colour: number;
  opacity: number;
}

/**
 * U-7's heat as it shows on it: its core, joints and light warming as its energy drains (`heroHeat`), and while it's
 * overheated, vapour venting from its back and shoulders.
 */
export class HeatEffects {
  private readonly puffs: VapourPuffs;
  private readonly at = { x: 0, y: 0, h: 0 };
  private readonly glow: Game<UnrecalledPlay>['renderer']['glow'];
  private untilPuff = 0;
  private nextBone = 0;

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly heat: ReturnType<typeof heroHeat>,
    private readonly vapour: VapourLook,
  ) {
    const { renderer } = game;
    this.puffs = new VapourPuffs(renderer, vapour.colour, vapour.opacity);
    this.glow = renderer.glow.bind(renderer);
    renderer.animate({ update: () => {}, setAllVisible: (visible) => this.puffs.setAllVisible(visible) });
  }

  /** Each frame, with U-7's core at `lit` (out while it's down): how much of its cool light to keep. */
  draw(lit: number, frameSeconds: number): number {
    const { state } = this.game;
    const { hero } = state;
    const keep = this.heat.draw(1 - energyShare(state), hero.x, hero.y, lit, frameSeconds, this.glow);
    this.vent(overheated(state) && !hero.dead, frameSeconds);
    this.puffs.update(frameSeconds);
    return keep;
  }

  private vent(venting: boolean, frameSeconds: number): void {
    const { vapour, at } = this;
    if (!venting) {
      this.untilPuff = 0;
      return;
    }
    this.untilPuff -= frameSeconds;
    if (this.untilPuff > 0) return;
    this.untilPuff = vapour.every * (0.6 + Math.random() * 0.8);
    const bone = vapour.bones[this.nextBone++ % vapour.bones.length]!;
    if (!this.game.renderer.actorBone(String(this.game.state.hero.id), bone, at)) return;
    this.puffs.puff(at.x, at.y, at.h, vapour.size, vapour.rise, vapour.seconds);
  }
}
