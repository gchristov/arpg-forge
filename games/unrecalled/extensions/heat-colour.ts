/** The colours U-7's core shows as it heats: `cool` while full, `warm` half drained and `hot` once empty. */
export interface HeatColours {
  cool: number;
  warm: number;
  hot: number;
}

/**
 * The colour at `heat`, from 0 (full, cool) to 1 (drained, hot), as 0xRRGGBB: from cool to warm over the first half,
 * then on to hot.
 */
export function heatColour(colours: HeatColours, heat: number): number {
  const h = Math.min(1, Math.max(0, heat));
  return h < 0.5 ? mix(colours.cool, colours.warm, h * 2) : mix(colours.warm, colours.hot, h * 2 - 1);
}

/** As a CSS colour, `#rrggbb`. */
export const heatCss = (colours: HeatColours, heat: number): string =>
  `#${heatColour(colours, heat).toString(16).padStart(6, '0')}`;

function mix(from: number, to: number, t: number): number {
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const a = (from >> shift) & 0xff;
    const b = (to >> shift) & 0xff;
    out |= Math.round(a + (b - a) * t) << shift;
  }
  return out;
}
