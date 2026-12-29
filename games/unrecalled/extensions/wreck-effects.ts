import type { Game } from '../../../engine/game/game';
import { DustRings } from '../effects/dust-rings';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { isWreck, WRECK_SIGNALS } from './wrecks';

/**
 * How wrecks look, in tiles and seconds: salvaged as the machine dies, a quick tear, a `flash` in `flashColour` over the wreck
 * for `flashSeconds` and `sparks` sparks in `sparkColour` flying from it towards U-7, `sparkHeight` up; crumbling away,
 * a small ring of dust `dustSize` across in `dustColour` over `dustSeconds`; and while it lies, shorting out about
 * `shortsPerSecond` times a second at random, each a spit of one to `shortSparks` sparks in `sparkColour` from a random
 * height up to `sparkHeight`, and one in `shortFlashEvery` a faint `shortFlash` flash for `shortFlashSeconds`.
 */
export interface WreckLook {
  flash: number;
  flashColour: number;
  flashSeconds: number;
  sparks: number;
  sparkColour: number;
  sparkHeight: number;
  dustSize: number;
  dustColour: number;
  dustSeconds: number;
  shortsPerSecond: number;
  shortSparks: number;
  shortFlash: number;
  shortFlashSeconds: number;
  shortFlashEvery: number;
}

/**
 * Machines salvaged as they die (`wrecks.ts`), torn open in sparks and a flash, wrecks shorting out in spits of sparks
 * while they lie, and crumbling away in a puff of dust.
 */
export class WreckEffects {
  private readonly sparks: Sparks;
  private readonly dust: DustRings;

  constructor(private readonly game: Game<UnrecalledPlay>, private readonly look: WreckLook) {
    const { renderer } = game;
    const sparks = new Sparks(renderer);
    const dust = new DustRings(renderer);
    this.sparks = sparks;
    this.dust = dust;
    renderer.animate({
      update: (_, frameSeconds) => {
        sparks.update(frameSeconds);
        dust.update(frameSeconds);
      },
      setAllVisible: (visible) => dust.setAllVisible(visible),
    });
  }

  react(events: SimEvent[]): void {
    const { look } = this;
    const { renderer, state } = this.game;
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if (e.name === WRECK_SIGNALS.salvaged) {
        renderer.effects.flash(e.x, e.y, look.flash, look.flashColour, look.flashSeconds);
        const { hero } = state;
        const d = Math.hypot(hero.x - e.x, hero.y - e.y) || 1;
        this.sparks.burst(e.x, e.y, look.sparkHeight, (hero.x - e.x) / d, (hero.y - e.y) / d, look.sparks, look.sparkColour, 1.2);
      } else if (e.name === WRECK_SIGNALS.crumbled) {
        this.dust.show(e.x, e.y, look.dustSize, 0.6, look.dustColour, look.dustSeconds);
      }
    }
  }

  draw(frameSeconds: number): void {
    const { look } = this;
    const { renderer, state } = this.game;
    const chance = look.shortsPerSecond * frameSeconds;
    for (const e of currentLevel(state).enemies) {
      if (!isWreck(e) || Math.random() >= chance) continue;
      const angle = Math.random() * Math.PI * 2;
      const count = 1 + Math.floor(Math.random() * look.shortSparks);
      const height = look.sparkHeight * (0.3 + 0.7 * Math.random());
      this.sparks.burst(e.x, e.y, height, Math.cos(angle), Math.sin(angle), count, look.sparkColour, 0.8);
      if (Math.random() * look.shortFlashEvery < 1) renderer.effects.flash(e.x, e.y, look.shortFlash, look.sparkColour, look.shortFlashSeconds);
    }
  }
}
