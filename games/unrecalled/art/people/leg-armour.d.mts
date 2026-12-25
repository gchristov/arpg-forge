type Vertex = { POSITION: number[]; NORMAL: number[]; JOINTS_0?: number[]; WEIGHTS_0?: number[] };

export interface Leg {
  side: number;
  hip: number[];
  knee: number[];
}

export interface LegArmour {
  region: { from: number; to: number; midline: number; chrome: number };
  rim: number;
  gap: number;
  plates: { around: [number, number]; height: [number, number]; lift: number | [number, number]; corner: number }[];
  machined: { share: number; lift: [number, number] };
}

export const LEG_ARMOUR: LegArmour;

export function legFrame(leg: Leg): (position: number[]) => { h: number; around: number; r: number };

export function legPlates(
  frame: (position: number[]) => { h: number; around: number; r: number },
  armour?: LegArmour,
  surface?: number[][],
): { edge: (position: number[]) => number; lift: (position: number[]) => number; machined: boolean }[];

export function armouredLegs<V extends Vertex>(
  mesh: { vertices: V[]; triangles: number[] },
  legs: Leg[],
  chrome: (vertex: V) => number,
  place: (vertex: V) => string,
  armour?: LegArmour,
): { vertices: V[]; triangles: number[]; dark: number[] };
