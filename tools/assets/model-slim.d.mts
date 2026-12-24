export interface SlimInfluence {
  weight: number;
  toBone: number[];
  axis: number[];
}

export function slimmedPoint(point: number[], influences: SlimInfluence[], amount: number): number[];
