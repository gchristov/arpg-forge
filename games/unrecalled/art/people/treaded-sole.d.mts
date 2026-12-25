import type { FootPlace } from './foot-frame.mjs';

export const ABOVE_FLOOR: number;

export function treadedSole(foot: {
  frame: (position: number[]) => FootPlace;
  place: (at: FootPlace) => number[];
  underside: (s: number) => number;
  floor: number;
  points: number[][];
}): { corners: number[][]; facing: number[] }[];
