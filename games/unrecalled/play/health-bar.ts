import { PX } from '../art/pixel';

/** How far clear of the top of a tall actor its health bar sits, in tiles. */
const CLEAR = 0.15;

/**
 * How high over an actor's feet its health bar sits, in tiles: by its body size (`scale`, 1 for an ordinary one), and
 * always clear of the top of its look (`height`), so a tall machine's bar never crosses its head.
 */
export const healthBarHeight = (look: { scale?: number; height: number }): number =>
  Math.max((44 * (look.scale ?? 1) + 6) * PX, look.height + CLEAR);
