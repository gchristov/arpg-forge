type Vertex = { POSITION: number[]; NORMAL: number[]; JOINTS_0?: number[]; WEIGHTS_0?: number[] };

export interface Foot {
  side: number;
  axis: { at: number[]; along: number[] };
  ball: number;
  ground: number;
}

export const ARMOUR: Record<string, unknown>;

export function armouredFeet<V extends Vertex>(
  mesh: { vertices: V[]; triangles: number[] },
  feet: Foot[],
  place: (vertex: V) => string,
): { vertices: V[]; triangles: number[]; dark: number[] };
