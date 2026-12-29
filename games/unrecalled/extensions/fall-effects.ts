import type { Game } from '../../../engine/game/game';
import type { ActorLook } from '../../../engine/render/look';
import { DustRings } from '../effects/dust-rings';
import { justLanded, type FallLook } from '../play/falls';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type Enemy } from '../rules/state';

/** How high off the floor a crashed machine's shards fly from. */
const SHARD_HEIGHT = 0.1;

/**
 * Flying machines landing as they crash to the floor dead (`play/falls.ts`, drawn by the world view): a small puff of
 * dust and a few shards as each touches down.
 */
export class FallEffects {
  private readonly dust: DustRings;
  /** The machines down lately, so each lands once. */
  private readonly landed = new Set<number>();

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly look: FallLook,
    private readonly actorLook: (kind: string) => ActorLook,
    private readonly shed: (x: number, y: number, height: number, count: number) => void,
  ) {
    const { renderer } = game;
    const dust = new DustRings(renderer);
    this.dust = dust;
    renderer.animate({
      update: (_, frameSeconds) => dust.update(frameSeconds),
      setAllVisible: (visible) => dust.setAllVisible(visible),
    });
  }

  draw(): void {
    const ls = currentLevel(this.game.state);
    for (const e of ls.enemies) this.land(e);
    for (const a of ls.allies) this.land(a);
  }

  private land(e: Enemy): void {
    if (!e.dead || !this.actorLook(e.kind).hover) return;
    const { look, landed } = this;
    if (!justLanded(look, e.deadFor)) {
      landed.delete(e.id);
      return;
    }
    if (landed.has(e.id)) return;
    landed.add(e.id);
    this.dust.show(e.x, e.y, look.dustSize, 0.6, look.dustColour, look.dustSeconds);
    this.shed(e.x, e.y, SHARD_HEIGHT, look.shards);
  }
}
