import type { Mood } from './look';

/** The viewer's light in `mood`: its colour, height above the ground in tiles, brightness and reach in tiles. */
export function viewerLightOf(mood: Mood): { colour: number; height: number; intensity: number; distance: number } {
  const { colour, height, intensity, reach } = mood.viewerLight;
  return { colour, height, intensity, distance: mood.viewerLightRadius * reach };
}
