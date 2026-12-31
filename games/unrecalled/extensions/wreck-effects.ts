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
 * height up to `sparkHeight`.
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
}

/**
 * Machines salvaged as they die (`wrecks.ts`), torn open in sparks and a flash, wrecks shorting out in spits of sparks
 * while they lie, and crumbling away in a puff of dust, each from where the body lies as drawn (`play/wreck-bodies.ts`)
 * rather than where the rules stand the wreck, since a death clip can carry the body away.
 */
export class WreckEffects {
  private readonly sparks: Sparks;
  private readonly dust: DustRings;
  /** Where a wreck's body lies, as drawn (`play/wreck-bodies.ts`), which its sparks and dust come from. */
  private readonly body = { x: 0, y: 0 };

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
        const { x, y } = this.bodyOf(e.enemyId, e.x, e.y);
        renderer.effects.flash(x, y, look.flash, look.flashColour, look.flashSeconds);
        const { hero } = state;
        const d = Math.hypot(hero.x - x, hero.y - y) || 1;
        this.sparks.burst(x, y, look.sparkHeight, (hero.x - x) / d, (hero.y - y) / d, look.sparks, look.sparkColour, 1.2);
      } else if (e.name === WRECK_SIGNALS.crumbled) {
        const { x, y } = this.bodyOf(e.enemyId, e.x, e.y);
        this.dust.show(x, y, look.dustSize, 0.6, look.dustColour, look.dustSeconds);
      }
    }
  }

  draw(frameSeconds: number): void {
    const { look } = this;
    const { state } = this.game;
    const chance = look.shortsPerSecond * frameSeconds;
    for (const e of currentLevel(state).enemies) {
      if (!isWreck(e) || Math.random() >= chance) continue;
      const angle = Math.random() * Math.PI * 2;
      const count = 1 + Math.floor(Math.random() * look.shortSparks);
      const height = look.sparkHeight * (0.3 + 0.7 * Math.random());
      const body = this.game.play.view.bodies.of(e, this.body);
      this.sparks.burst(body.x, body.y, height, Math.cos(angle), Math.sin(angle), count, look.sparkColour, 0.8);
    }
  }

  /** Where the body of the machine `id` lies, or (`x`, `y`) if it's gone. */
  private bodyOf(id: number | undefined, x: number, y: number): { x: number; y: number } {
    const machine = currentLevel(this.game.state).enemies.find((e) => e.id === id);
    if (!machine) return Object.assign(this.body, { x, y });
    return this.game.play.view.bodies.of(machine, this.body);
  }
}
