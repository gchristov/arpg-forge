import * as THREE from 'three';
import type { Game } from '../../../engine/game/game';
import { Shards } from '../effects/shards';
import { Sparks, type SparksLook } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { platingLeft, PLATING_SIGNALS, wearsPlating } from './plating';
import type { platingArmour } from './plating-armour';

/**
 * How plating takes hits and breaks, for the look only, in tiles and seconds, read each frame so it can be tuned live;
 * everything flies off U-7's body, from where its `bones` are, the first its chest:
 *
 * - `hit`: a hit on the plating throws `sparks` of hot metal in `colour` off U-7's chest, and shakes the screen by
 *   `shake`, less than a hit to health, with no red flash.
 * - `sparks`: how its sparks look against the usual, their size and how white they start.
 * - `flakes`: once less than `below` of it is left, each hit also knocks `shards` small pieces off the chest.
 * - `shatter`: breaking, it bursts into `shards` pieces and `sparks`, shared between the bones, U-7 flashing with
 *   `flash` light added to its colours for `flashSeconds` and a light `light` strong, `lightRadius` round, round it
 *   fading as fast, and shakes the screen by `shake`.
 * - `shard`: each piece, `size` across, flying out at `speed` and up at `rise`, in the plating's dark metal.
 */
export interface PlatingEffectsLook {
  bones: string[];
  hit: { sparks: number; colour: number; shake: number };
  sparks: SparksLook;
  flakes: { below: number; shards: number };
  shatter: { shards: number; sparks: number; flash: number; flashSeconds: number; light: number; lightRadius: number; shake: number };
  shard: { size: number; speed: number; rise: number; colour: number; metalness: number; roughness: number };
}

/** Where a chest is when its bone can't be found: this far up from U-7's feet. */
const CHEST_HEIGHT = 0.75;

/**
 * Draws the plating U-7 wears (`plating-armour.ts`) and what happens to it: sparks off it as it takes a hit, pieces
 * flaking off it near the end, and bursting off U-7's body in shards with a flash as it breaks; it gleams as it goes on
 * or is made whole.
 */
export class PlatingEffects {
  private readonly sparks: Sparks;
  private readonly shards: Shards;
  /** Where on U-7 its plating's pieces last flew from. */
  private readonly at = { x: 0, y: 0, h: 0 };
  private flashLeft = 0;

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly look: PlatingEffectsLook,
    private readonly armour: ReturnType<typeof platingArmour>,
    private readonly holds: number,
  ) {
    const { renderer } = game;
    this.sparks = new Sparks(renderer, look.sparks);
    const { shard } = look;
    // Drawn without writing depth, so a shard flying past U-7 isn't taken for a wall hiding it, which shows its outline.
    const metal = new THREE.MeshStandardMaterial({
      color: shard.colour, metalness: shard.metalness, roughness: shard.roughness, transparent: true, depthWrite: false,
    });
    this.shards = new Shards(renderer, metal);
    renderer.animate({
      update: () => {},
      setAllVisible: (visible) => this.shards.setAllVisible(visible),
    });
  }

  react(events: SimEvent[]): void {
    const { look, at } = this;
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      switch (e.name) {
        case PLATING_SIGNALS.hit: {
          this.find(look.bones[0]!, e.x, e.y);
          this.sparks.burst(at.x, at.y, at.h, 1, 0, look.hit.sparks, look.hit.colour, Math.PI);
          this.game.renderer.shake(look.hit.shake);
          if ((e.left ?? 0) / this.holds < look.flakes.below) this.burstShards(look.flakes.shards, 0.6);
          break;
        }
        case PLATING_SIGNALS.broken: {
          const { shatter, bones } = look;
          this.armour.broke();
          for (const bone of bones) {
            this.find(bone, e.x, e.y);
            this.burstShards(Math.ceil(shatter.shards / bones.length), 1);
            this.sparks.burst(at.x, at.y, at.h, 1, 0, Math.ceil(shatter.sparks / bones.length), look.hit.colour, Math.PI);
          }
          this.find(bones[0]!, e.x, e.y);
          this.game.play.view.flash(this.game.state.hero.id, shatter.flash, shatter.flashSeconds);
          this.game.renderer.shake(shatter.shake);
          this.flashLeft = shatter.flashSeconds;
          break;
        }
        case PLATING_SIGNALS.worn:
        case PLATING_SIGNALS.restored:
          this.armour.gleam();
          break;
      }
    }
  }

  draw(frameSeconds: number): void {
    const { state, renderer } = this.game;
    this.sparks.update(frameSeconds);
    this.shards.update(frameSeconds);
    this.armour.draw(wearsPlating(state), platingLeft(state) / this.holds, frameSeconds);
    if (this.flashLeft > 0) {
      const { shatter } = this.look;
      renderer.glow(this.at.x, this.at.y, shatter.lightRadius, this.look.hit.colour, shatter.light * (this.flashLeft / shatter.flashSeconds));
      this.flashLeft = Math.max(0, this.flashLeft - frameSeconds);
    }
  }

  /** Where U-7's `bone` is now, or about its chest over (`x`, `y`) if the bone can't be found. */
  private find(bone: string, x: number, y: number): void {
    const { at } = this;
    if (this.game.renderer.actorBone(String(this.game.state.hero.id), bone, at)) return;
    at.x = x;
    at.y = y;
    at.h = CHEST_HEIGHT;
  }

  private burstShards(count: number, strength: number): void {
    const { at } = this;
    const { shard } = this.look;
    this.shards.burst(at.x, at.y, at.h, count, shard.size, shard.speed * strength, shard.rise * strength);
  }
}
