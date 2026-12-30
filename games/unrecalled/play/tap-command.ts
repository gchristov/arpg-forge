import type { Vec2 } from '../../../engine/core/math';
import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import { currentLevel, type Command, type GameState } from '../rules/state';
import { PX } from '../art/pixel';
import { linkableWreck } from '../extensions/allies';

/** Taps within this many pixels (at zoom 1) of an actor's body pick it: about a fingertip on a phone. */
const TAP_REACH_PX = 44;
/** Chests count from this far from their tile's middle, in tiles, so a tap needn't land on the tile itself. */
const THING_REACH = 0.9;
/** Where on an actor's body a tap aims, in screen pixels above its feet at zoom 1. */
const BODY_PX = 18;

const screenPoint: Vec2 = { x: 0, y: 0 };

/** What tapping needs from the renderer: where things are on screen, and what lies under a screen point. */
export type TapView = Pick<SceneRenderer, 'screenPosition' | 'pick' | 'zoom'>;

/**
 * Turns a tap on the world at screen point `x`, `y` into a command, checking in this order: enemies, the wreck U-7 can
 * Link onto (Linking it), chests, then the ground. Null when the tap hits nothing.
 */
export function tapCommand(state: GameState, renderer: TapView, scaleOf: (kind: string) => number, x: number, y: number): Command | null {
  const ls = currentLevel(state);
  let best: { id: number; d: number } | null = null;
  for (const e of ls.enemies) {
    if (e.dead) continue;
    const scale = scaleOf(e.kind);
    const p = renderer.screenPosition(e.x, e.y, BODY_PX * PX * scale, screenPoint);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < TAP_REACH_PX * renderer.zoom * Math.max(1, scale * 0.9) && (!best || d < best.d)) best = { id: e.id, d };
  }
  if (best) return { type: 'attack', enemyId: best.id };
  const wreck = linkableWreck(state);
  if (wreck) {
    const p = renderer.screenPosition(wreck.x, wreck.y, BODY_PX * PX * scaleOf(wreck.kind), screenPoint);
    if (Math.hypot(p.x - x, p.y - y) < TAP_REACH_PX * renderer.zoom) return { type: 'link' };
  }
  const ground = renderer.pick(x, y)?.ground;
  if (!ground) return null;
  return chestAt(state, ground) ?? { type: 'walk', x: ground.x, y: ground.y };
}

/**
 * A tap on the world when the player walks and fights by other means, such as a stick and buttons: it only opens
 * chests. Null when it hits none.
 */
export function chestTapCommand(state: GameState, renderer: TapView, x: number, y: number): Command | null {
  const ground = renderer.pick(x, y)?.ground;
  return ground ? chestAt(state, ground) : null;
}

/** Opening the unopened chest nearest a tap on the ground, if one is close enough. */
function chestAt(state: GameState, ground: Vec2): Command | null {
  let best = -1;
  let bestDistance = THING_REACH;
  for (const [index, c] of currentLevel(state).containers.entries()) {
    if (c.opened) continue;
    const d = Math.hypot(ground.x - (c.tx + 0.5), ground.y - (c.ty + 0.5));
    if (d < bestDistance) [best, bestDistance] = [index, d];
  }
  return best >= 0 ? { type: 'open', index: best } : null;
}
