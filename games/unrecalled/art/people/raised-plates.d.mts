export type Vertex = Record<string, number[]> & { POSITION: number[]; NORMAL: number[] };

export interface Plate {
  edge: (position: number[]) => number;
  lift: (position: number[]) => number;
}

export function raisePlates(mesh: {
  vertices: Vertex[];
  triangles: number[];
  inside: (vertex: Vertex) => boolean;
  plates: Plate[];
  rim?: number;
}): { vertices: Vertex[]; triangles: number[]; dark: number[] };
