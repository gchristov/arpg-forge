import type { RingPlate } from './ring-plates.mjs';

type Vertex = { POSITION: number[]; NORMAL: number[]; JOINTS_0?: number[]; WEIGHTS_0?: number[] };

export interface Leg {
  side: number;
  hip: number[];
  knee: number[];
}

export interface LegArmour {
  region: { from: number; to: number; chrome: number };
  rim: number;
  gap: number;
  plates: RingPlate[];
  belt: RingPlate[];
  machined: { share: number; lift: [number, number] };
}

export const LEG_ARMOUR: LegArmour;

export function legFrame(leg: Leg): (position: number[]) => { h: number; around: number; r: number };

export function legPlates(
  leg: Leg,
  armour?: LegArmour,
  surface?: number[][],
): { edge: (position: number[]) => number; lift: (position: number[]) => number; shape?: (position: number[]) => number }[];

export function armouredLegs<V extends Vertex>(
  mesh: { vertices: V[]; triangles: number[] },
  legs: Leg[],
  chrome: (vertex: V) => number,
  place: (vertex: V) => string,
  armour?: LegArmour,
): { vertices: V[]; triangles: number[]; dark: number[] };
