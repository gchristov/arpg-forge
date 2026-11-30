import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import type { Beacon } from '../rules/level';

/**
 * How bright a beacon is, from 0.3 to 1 of its strongest, at `seconds` on the render clock: it sweeps past about twice
 * a second, bright when it faces the room and dim between.
 */
export const beaconBrightness = (seconds: number, seed: number): number => 0.3 + 0.7 * Math.max(0, Math.sin(seconds * 12 + seed)) ** 2;

/** Lights a floor's alarm beacons for the coming frame, in the look's light colours by name. */
export function drawBeacons(
  renderer: Pick<SceneRenderer, 'glow'>, beacons: readonly Beacon[], colourOf: (name: string) => number, seconds: number,
): void {
  for (const b of beacons) renderer.glow(b.x, b.y, b.radius, colourOf(b.colour), b.intensity * beaconBrightness(seconds, b.seed));
}
