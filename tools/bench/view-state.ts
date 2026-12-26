import type { WorldPoint } from './framing';

/** The light a subject is shown under: the game's own, or a plain neutral one for checking a kit as it comes. */
export type BenchLight = 'game' | 'plain';

/**
 * Everything the bench shows, kept only while the page is open: the subject, its clip and how far into it, whether it
 * plays, how it's turned, the camera, where it looks (from the subject's feet), the light, whether the game's dressing
 * is on, and the game's toggles.
 */
export interface BenchView {
  subject: string;
  clip: string;
  time: number;
  playing: boolean;
  turn: number;
  pitch: number;
  closeness: number;
  focus: WorldPoint;
  light: BenchLight;
  dressed: boolean;
  toggles: Record<string, number>;
}
