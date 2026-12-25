import type { RingFrame, RingPlate } from './ring-plates.mjs';

type Vertex = { POSITION: number[]; NORMAL: number[]; JOINTS_0?: number[]; WEIGHTS_0?: number[] };

interface Region {
  clear: number;
  subdivide: { times: number; near?: number };
}

export interface UpperArmour {
  rim: number;
  gap: number;
  machined: { share: number; lift: [number, number] };
  chest: Region & { axis: number; reach: number; plates: RingPlate[] };
  shoulders: { plates: RingPlate[] };
  arms: Region & { forearm: RingPlate[]; hand: RingPlate[] };
  face: Region & { axis: number; plates: RingPlate[]; lines: { around: [number, number]; height: [number, number] }[] };
}

export interface Arm {
  side: number;
  upperarm: number[];
  lowerarm: number[];
  hand: number[];
  knuckle: number[];
}

export const UPPER_ARMOUR: UpperArmour;

export function uprightFrame(axis: number): RingFrame;

export function armFrame(arm: { side: number; from: number[]; to: number[] }): RingFrame;

export function armouredUpperBody<V extends Vertex>(
  mesh: { vertices: V[]; triangles: number[] },
  body: { arms: Arm[] },
  chrome: { chest: (vertex: V) => number; arms: (vertex: V) => number; face: (vertex: V) => number },
  place: (vertex: V) => string,
  armour?: UpperArmour,
): { vertices: V[]; triangles: number[]; dark: number[] };
