type Vertex = { POSITION: number[]; NORMAL: number[] };

export interface Plate {
  edge: (position: number[]) => number;
  lift: (position: number[]) => number;
  towards?: (normal: number[]) => number[];
  shape?: (position: number[]) => number;
}

export function raisePlates<V extends Vertex>(mesh: {
  vertices: V[];
  triangles: number[];
  inside: (vertex: V) => boolean;
  plates: Plate[];
  lines?: { edges: ((position: number[]) => number)[] }[];
  rim: number;
}): { vertices: V[]; triangles: number[]; dark: number[] };

export function splitAlong<V extends Vertex>(mesh: {
  vertices: V[];
  triangles: number[];
  chosen: (triangle: number) => boolean;
  edge: (position: number[]) => number;
}): { vertices: V[]; triangles: number[] };

export function cutAlong<V extends Vertex>(mesh: {
  vertices: V[];
  triangles: number[];
  chosen: (triangle: number) => boolean;
  edge: (position: number[]) => number;
}): { vertices: V[]; triangles: number[]; foot: Set<number>; lip: Set<number>; wallFoot: Set<number>; wallTop: Set<number>; surface: Map<number, number[]> };
