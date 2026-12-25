export interface Body {
  points: number[][];
  length: number;
  forward: number[];
  side: number[];
}

export function roomAt(body: Body, y: number, direction: number[]): number;
export function keptIn(body: Body, point: number[], margin: number, fill: number): number[];
