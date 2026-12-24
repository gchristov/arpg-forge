export interface BootPart {
  positions: number[];
  normals: number[];
  indices: number[];
}

export interface Outline {
  middle: [number, number];
  half: [number, number];
}

export const RIM: number;

export function onOutline(outline: Outline, angle: number, grow?: number): [number, number];

export function bootShape(outline: Outline): { boot: BootPart; band: BootPart; studs: BootPart };
