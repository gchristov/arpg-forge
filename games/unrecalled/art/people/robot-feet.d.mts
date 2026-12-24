export interface FootSmoothing {
  cell: number;
  foot: { close: number; open: number; blur: number };
  toes: { close: number; open: number; blur: number };
  front: [number, number];
}

export const SMOOTHING: FootSmoothing;

export function smoothFoot(foot: {
  points: number[][];
  triangles: number[];
  moving: boolean[];
  sole: boolean[];
  ankle: number;
  ball: number;
  tip: number;
  smoothing?: FootSmoothing;
}): number[][];

export function normalsOf(points: number[][], triangles: number[]): number[][];
