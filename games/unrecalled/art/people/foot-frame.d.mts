export interface FootPlace {
  s: number;
  c: number;
  h: number;
}

export function footFrame(foot: {
  side: number;
  axis: { at: number[]; along: number[] };
  ball: number;
  ground: number;
}): { frame: (position: number[]) => FootPlace; place: (at: FootPlace) => number[] };
