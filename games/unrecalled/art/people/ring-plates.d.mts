export interface RingPlate {
  around: [number, number];
  height: [number, number];
  lift: number | [number, number];
  corner: number | [number, number];
  chamfer?: number | [number, number];
  middle?: boolean;
}

export type RingFrame = (position: number[]) => { h: number; around: number; r: number };

export const rounded: (r: number, ...fields: number[]) => number;

export const turn: (a: number, b: number) => number;

export function ringPlates(
  frame: RingFrame,
  layout: { plates: RingPlate[]; gap: number; machined?: { share: number; lift: [number, number] } },
  surface?: number[][],
  bound?: (position: number[]) => number,
): { edge: (position: number[]) => number; lift: (position: number[]) => number; shape?: (position: number[]) => number }[];

export function mirrored<P extends RingPlate>(plates: P[]): P[];

export function surfaceSamples<V extends { POSITION: number[] }>(
  mesh: { vertices: V[]; triangles: number[] },
  inside: (vertex: V) => boolean,
): number[][];
