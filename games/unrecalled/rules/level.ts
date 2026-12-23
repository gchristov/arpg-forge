import type { Level as MapLevel } from '../../../engine/world/level';

/** A level as this game plays it: the engine's map of it, with its name and subtitle for the banner. */
export interface Level extends MapLevel {
  name: string;
  subtitle: string;
}
