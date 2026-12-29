import type { Game } from '../../../engine/game/game';
import type { ActorLook } from '../../../engine/render/look';
import { Debris, type DebrisLook } from '../effects/debris';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';

/**
 * How machines shed metal as they fight: each hit that deals damage breaks off `hit.pieces` (from the first to the
 * second, both included), `hit.critExtra` more on a crit, flying away from U-7 fanned up to `hit.spread` radians each
 * side; dying, they burst into `death.pieces` all round. Pieces leave from `fromHeight` of the machine's height, over
 * the height it floats at if it flies, and look and move as `piece` says.
 */
export interface MachineDebrisLook {
  hit: { pieces: [number, number]; critExtra: number; spread: number };
  death: { pieces: [number, number] };
  fromHeight: number;
  piece: DebrisLook;
}

/** Machines shedding small shards of metal as they're hit and as they die. */
export class DebrisEffects {
  private readonly debris: Debris;

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly look: MachineDebrisLook,
    private readonly actorLook: (kind: string) => ActorLook,
  ) {
    const { renderer } = game;
    const debris = new Debris(renderer, look.piece);
    this.debris = debris;
    renderer.animate({
      update: (_, frameSeconds) => debris.update(frameSeconds),
      setAllVisible: (visible) => debris.setAllVisible(visible),
    });
  }

  react(events: SimEvent[]): void {
    const { look } = this;
    const { hero } = this.game.state;
    for (const e of events) {
      if (e.type === 'EnemyDamaged') {
        const kind = this.kindOf(e.enemyId);
        if (e.amount === 0 || !kind) continue;
        const d = Math.hypot(e.x - hero.x, e.y - hero.y);
        const awayX = d > 0 ? (e.x - hero.x) / d : 1;
        const awayY = d > 0 ? (e.y - hero.y) / d : 0;
        const count = within(look.hit.pieces) + (e.crit ? look.hit.critExtra : 0);
        this.debris.burst(e.x, e.y, this.heightOf(kind), awayX, awayY, look.hit.spread, count);
      } else if (e.type === 'EnemyKilled') {
        this.debris.burst(e.x, e.y, this.heightOf(e.kind), 1, 0, Math.PI, within(look.death.pieces));
      }
    }
  }

  /** Throws `count` pieces all round from `x`, `y`, `height` tiles up, such as off a machine crashing to the floor. */
  shed(x: number, y: number, height: number, count: number): void {
    this.debris.burst(x, y, height, 1, 0, Math.PI, count);
  }

  /** How high above the floor a machine of `kind` sheds its pieces. */
  private heightOf(kind: string): number {
    const { height, hover } = this.actorLook(kind);
    return (hover?.height ?? 0) + height * this.look.fromHeight;
  }

  /** The kind of the machine `id`, on either side. */
  private kindOf(id: number): string | undefined {
    const ls = currentLevel(this.game.state);
    for (const e of ls.enemies) if (e.id === id) return e.kind;
    for (const a of ls.allies) if (a.id === id) return a.kind;
    return undefined;
  }
}

/** A whole number from `low` to `high`, both included. */
const within = ([low, high]: [number, number]): number => low + Math.floor(Math.random() * (high - low + 1));
