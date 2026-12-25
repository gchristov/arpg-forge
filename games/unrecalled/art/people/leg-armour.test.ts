import { describe, expect, it } from 'vitest';
import { armouredLegs, LEG_ARMOUR, legFrame, legPlates } from './leg-armour.mjs';

interface Vertex {
  POSITION: number[];
  NORMAL: number[];
  JOINTS_0: number[];
  WEIGHTS_0: number[];
}

const AXIS = [0.12, -0.03];
const RADIUS = 0.08;
const [BOTTOM, TOP] = [0.45, 1.1];
/** Where the leg's chrome ends: below it, the leg is skinned to the calf (joint 2), above it to the thigh (joint 1). */
const CHROME_FROM = 0.55;

/**
 * A smooth thigh: an upright tube 16 cm across, on the left (x above zero), its points in rings a centimetre apart,
 * skinned to the thigh above its knee and to the calf below, blended over a few centimetres.
 */
function tubeLeg(round = 48, bump = 0) {
  const vertices: Vertex[] = [];
  const rings = Math.round((TOP - BOTTOM) / 0.01);
  for (let i = 0; i <= rings; i++) {
    const y = BOTTOM + ((TOP - BOTTOM) * i) / rings;
    const thigh = Math.min(1, Math.max(0, 0.5 + (y - CHROME_FROM) / 0.04));
    for (let k = 0; k < round; k++) {
      const turn = (2 * Math.PI * k) / round;
      const normal = [Math.sin(turn), 0, Math.cos(turn)];
      const radius = RADIUS + bump * muscle(y, turn);
      vertices.push({
        POSITION: [AXIS[0]! + normal[0]! * radius, y, AXIS[1]! + normal[2]! * radius],
        NORMAL: normal,
        JOINTS_0: [1, 2, 0, 0],
        WEIGHTS_0: [thigh, 1 - thigh, 0, 0],
      });
    }
  }
  const triangles: number[] = [];
  const at = (i: number, k: number) => i * round + (k % round);
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < round; k++) triangles.push(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i, k + 1));
  }
  return { vertices, triangles };
}

/** A muscle over the front of the thigh, from nothing round its edge to 1 at its peak, by height and way round. */
const muscle = (y: number, turn: number) => Math.max(0, 1 - ((y - 0.685) / 0.04) ** 2 - (Math.atan2(Math.sin(turn), Math.cos(turn)) / 0.5) ** 2);

/** How far a point lies outside the tube's surface, in metres. */
const outside = ([x, , z]: number[]) => Math.hypot(x! - AXIS[0]!, z! - AXIS[1]!) - RADIUS;

function faceNormal(points: number[][]) {
  const [a, b, c] = points as [number[], number[], number[]];
  const [u, w] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)];
  return [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
}

describe('armouredLegs', () => {
  const bare = tubeLeg();
  const leg = { side: 1, hip: [AXIS[0]!, 0.97, AXIS[1]!], knee: [AXIS[0]!, 0.54, AXIS[1]!] };
  const chrome = (v: Vertex) => v.WEIGHTS_0[0]!;
  const place = (v: Vertex) => v.POSITION.map((x) => Math.round(x * 1e5)).join(',');
  const armoured = armouredLegs(bare, [leg], chrome, place);
  const heights = armoured.vertices.map((v) => outside(v.POSITION));
  const plates = legPlates(leg);
  const corners = (triangles: number[], t: number) => triangles.slice(t, t + 3).map((v) => armoured.vertices[v]!);

  it('raises every plate clearly proud of the leg, with dark walls and rims round them', () => {
    expect(armoured.dark.length).toBeGreaterThan(0);
    for (const plate of plates) {
      const on = armoured.vertices.filter((v) => plate.edge(v.POSITION) < -0.002);
      expect(on.length).toBeGreaterThan(0);
      for (const v of on) expect(outside(v.POSITION)).toBeGreaterThan(0.0035);
    }
  });

  it('puts up walls that face away from their plates', () => {
    let walls = 0;
    for (let t = 0; t < armoured.dark.length; t += 3) {
      const points = corners(armoured.dark, t).map((v) => v.POSITION);
      const rise = points.map(outside);
      const n = faceNormal(points);
      const length = Math.hypot(...n);
      // Where a cut runs through a corner, its piece of wall there has no area, and faces no way.
      if (Math.max(...rise) - Math.min(...rise) < 0.002 || length < 1e-12) continue;
      walls++;
      const middle = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k]!, 0) / 3);
      const plate = plates.reduce((near, p) => (Math.abs(p.edge(middle)) < Math.abs(near.edge(middle)) ? p : near));
      const ahead = middle.map((x, k) => x + (n[k]! / length) * 0.001);
      expect(plate.edge(ahead)).toBeGreaterThan(plate.edge(middle));
    }
    expect(walls).toBeGreaterThan(0);
  });

  it('keeps the outline within 8 mm of the bare leg and sinks nothing into it', () => {
    expect(Math.max(...heights)).toBeLessThan(0.008);
    expect(Math.min(...heights)).toBeGreaterThan(-0.001);
  });

  it('keeps the armour on the chrome, clear of where it ends, and the glass below as it was', () => {
    const lifted = armoured.vertices.filter((v) => outside(v.POSITION) > 0.0005);
    const dark = armoured.dark.map((v) => armoured.vertices[v]!);
    for (const v of [...lifted, ...dark]) expect(chrome(v)).toBeGreaterThanOrEqual(LEG_ARMOUR.region.chrome);
    bare.vertices.forEach((v, i) => {
      if (chrome(v) < 0.5) expect(armoured.vertices[i]!.POSITION).toEqual(v.POSITION);
    });
    const glass = (vertices: Vertex[], triangles: number[]) =>
      Array.from({ length: triangles.length / 3 }, (_, t) => t * 3).filter((t) => [0, 1, 2].every((k) => chrome(vertices[triangles[t + k]!]!) < 0.5)).length;
    expect(glass(armoured.vertices, armoured.triangles)).toBe(glass(bare.vertices, bare.triangles));
  });

  it('skins every new point as the surface where it lies, so the armour bends with the hip and knee', () => {
    for (const v of armoured.vertices.slice(bare.vertices.length)) {
      expect(v.WEIGHTS_0.reduce((sum, w) => sum + w, 0)).toBeCloseTo(1, 6);
      for (const [k, joint] of v.JOINTS_0.entries()) if (v.WEIGHTS_0[k]! > 0) expect([1, 2]).toContain(joint);
    }
  });
});

describe('armouredLegs over a muscle', () => {
  const BUMP = 0.003;
  const bare = tubeLeg(48, BUMP);
  const leg = { side: 1, hip: [AXIS[0]!, 0.97, AXIS[1]!], knee: [AXIS[0]!, 0.54, AXIS[1]!] };
  const place = (v: Vertex) => v.POSITION.map((x) => Math.round(x * 1e5)).join(',');
  const armoured = armouredLegs(bare, [leg], (v) => v.WEIGHTS_0[0]!, place);
  const [front] = legPlates(leg);
  const onFront = (vertices: Vertex[]) => vertices.filter((v) => front!.edge(v.POSITION) < -0.004 && Math.abs(v.POSITION[1]! - 0.685) < 0.05);
  const spread = (vertices: Vertex[]) => {
    const out = vertices.map((v) => outside(v.POSITION));
    return Math.max(...out) - Math.min(...out);
  };

  it('machines the plate over it flatter than the muscle under it, still proud of it and within 8 mm', () => {
    expect(spread(onFront(armoured.vertices))).toBeLessThan(spread(onFront(bare.vertices)) * 0.75);
    const bareAt = (v: Vertex) => outside(v.POSITION) - BUMP * muscle(v.POSITION[1]!, Math.atan2(v.POSITION[0]! - AXIS[0]!, v.POSITION[2]! - AXIS[1]!));
    for (const v of onFront(armoured.vertices)) {
      expect(bareAt(v)).toBeGreaterThan(0.0035);
      expect(bareAt(v)).toBeLessThan(0.008);
    }
  });

  it('shades the machined face as the smooth surface fitted under it, not the muscle', () => {
    /** How far, in degrees, a direction at `p` leans from straight out from the leg's axis. */
    const lean = (p: number[], n: number[]) => {
      const out = [p[0]! - AXIS[0]!, 0, p[2]! - AXIS[1]!];
      // Either way along it: the test leg's triangles are wound to face in.
      const cos = Math.abs(n[0]! * out[0]! + n[2]! * out[2]!) / (Math.hypot(...n) * Math.hypot(...out));
      return (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
    };
    const steepest = (vertices: Vertex[], triangles: number[], normal: (corners: Vertex[]) => number[][]) => {
      let most = 0;
      for (let t = 0; t < triangles.length; t += 3) {
        const corners = triangles.slice(t, t + 3).map((v) => vertices[v]!);
        if (!corners.every((v) => front!.edge(v.POSITION) < -0.004 && Math.abs(v.POSITION[1]! - 0.685) < 0.04)) continue;
        normal(corners).forEach((n, k) => (most = Math.max(most, lean(corners[k]!.POSITION, n))));
      }
      return most;
    };
    const muscle = steepest(bare.vertices, bare.triangles, (corners) => corners.map(() => faceNormal(corners.map((v) => v.POSITION))));
    const shaded = steepest(armoured.vertices, armoured.triangles, (corners) => corners.map((v) => v.NORMAL));
    expect(muscle).toBeGreaterThan(1);
    expect(shaded).toBeLessThan(muscle / 2);
  });
});

describe('legPlates', () => {
  const leg = { side: 1, hip: [AXIS[0]!, 0.97, AXIS[1]!], knee: [AXIS[0]!, 0.54, AXIS[1]!] };
  const plates = legPlates(leg);
  const [front, upperInnerFront, , , , , , inner, , , knee] = plates;
  /** The point on the bare leg `around` degrees round it and `h` high. */
  const at = (around: number, h: number) => {
    const turn = (around * Math.PI) / 180;
    return [AXIS[0]! + Math.sin(turn) * RADIUS, h, AXIS[1]! + Math.cos(turn) * RADIUS];
  };
  /** How far round the leg a millimetre beyond the edge of the panel gap is, in degrees. */
  const pastGap = ((LEG_ARMOUR.gap / 2 + 0.001) / RADIUS) * (180 / Math.PI);

  it('cuts the upper front plates\' top corners off at an angle, as machined panels are', () => {
    const corner = upperInnerFront!.edge(at(-3 - pastGap, 0.86 - 0.001));
    const alongTop = upperInnerFront!.edge(at(-29, 0.86 - 0.001));
    const downTheSide = upperInnerFront!.edge(at(-3 - pastGap, 0.8));
    expect(corner).toBeGreaterThan(0);
    expect(alongTop).toBeLessThan(0);
    expect(downTheSide).toBeLessThan(0);
  });

  it('squares the front and knee plates\' corners where their gap meets the inner plate, leaving no notch', () => {
    expect(legFrame(leg)(at(-55 + pastGap, 0.7)).around).toBeCloseTo(-55 + pastGap, 6);
    expect(front!.edge(at(-55 + pastGap, 0.634 + 0.001))).toBeLessThan(0);
    expect(knee!.edge(at(-55 + pastGap, 0.626 - 0.001))).toBeLessThan(0);
    expect(inner!.edge(at(-55 - pastGap, 0.62 + 0.001))).toBeLessThan(0);
  });
});
