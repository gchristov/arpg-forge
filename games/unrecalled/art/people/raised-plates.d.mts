type Vertex = { POSITION: number[]; NORMAL: number[] };

export function cutAlong<V extends Vertex>(mesh: {
  vertices: V[];
  triangles: number[];
  chosen: (triangle: number) => boolean;
  edge: (position: number[]) => number;
}): { vertices: V[]; triangles: number[]; foot: Set<number>; lip: Set<number>; wallFoot: Set<number>; wallTop: Set<number>; surface: Map<number, number[]> };

export function lifted<V extends Vertex>(vertices: V[], lift: (index: number, vertex: V) => number, surface?: Map<number, number[]>): V[];
