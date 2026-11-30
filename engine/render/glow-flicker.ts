import type { LevelLight } from '../world/level';
import type { GlowLook } from './look';

/** How far a level light reaches at `seconds`, as times its steady reach: 1 for a steady light, wavering for one that flickers. */
export function flickerOf(light: Pick<LevelLight, 'flicker' | 'seed'>, seconds: number, waves: GlowLook['flicker']): number {
  let reach = 1;
  if (light.flicker) for (const w of waves) reach += Math.sin(seconds * w.rate + light.seed * w.phase) * w.depth * light.flicker;
  return reach;
}
