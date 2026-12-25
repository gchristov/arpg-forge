// Plates laid out round a part of a body, such as a leg, the chest or a forearm, by how far along it they run and how
// far round it, as raisePlates (raised-plates.mjs) takes them. A frame tells, for a position, how far along the part
// it lies (`h`), the way round it (`around`, in degrees) and how far from its axis (`r`). Each plate's face can be
// machined: pulled part of the way to the smooth surface that best fits the body under it, curved round the part and
// straight along it, so it reads as a made plate rather than following every muscle.
import { plateFit } from './plate-fit.mjs';

/** Where the intersection of `fields` (each below zero inside) ends, with its corners rounded `r` across. */
export const rounded = (r, ...fields) => {
  const q = fields.map((f) => f + r);
  return Math.hypot(...q.map((x) => Math.max(x, 0))) + Math.min(Math.max(...q), 0) - r;
};

/** The way from `a` to `b`, in degrees, between -180 and 180. */
export const turn = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

/**
 * The `plates` as `raisePlates` takes them, for a part of frame `frame`, `gap` apart where they lie side by side. Each
 * runs between two ways round (`around`, going the positive way from the first) and two distances along (`height`),
 * raised `lift`, or domed from `lift[0]` at its edge to `lift[1]` in its middle, with its corners rounded `corner`
 * across, or `corner[0]` at its bottom and `corner[1]` at its top: corners that meet another plate's straight side
 * are kept nearly square, so the gaps meet squarely rather than opening into a notch. With `machined` (`share` and
 * `lift`), its face is pulled that share of the way from the body's own shape to the smooth surface that best fits
 * those of the body's `surface` points (positions) under it, kept between `lift[0]` and `lift[1]` proud of the body.
 * Each plate is also kept where `bound(position)` is below zero, if given.
 */
export function ringPlates(frame, { plates, gap, machined }, surface = [], bound) {
  return plates.map(({ around: [from, to], height: [bottom, top], lift, corner }) => {
    const [middle, half] = [(from + to) / 2, (to - from) / 2];
    const [edgeLift, middleLift] = typeof lift === 'number' ? [lift, lift] : lift;
    const [bottomCorner, topCorner] = typeof corner === 'number' ? [corner, corner] : corner;
    const across = (around) => turn(middle, around) / half;
    const up = (h) => (2 * h - top - bottom) / (top - bottom);
    const edge = (p) => {
      const { h, around, r } = frame(p);
      const sideways = ((Math.abs(turn(middle, around)) - half) * Math.PI * r) / 180;
      const fields = [sideways + gap / 2, bottom - h, h - top];
      return rounded(h < (bottom + top) / 2 ? bottomCorner : topCorner, ...(bound ? [...fields, bound(p)] : fields));
    };
    const under = machined ? surface.filter((p) => edge(p) < 0).map((p) => {
      const { h, around, r } = frame(p);
      return [across(around), up(h), r];
    }) : [];
    const smooth = under.length >= 5 ? plateFit(under) : null;
    return {
      edge,
      lift: (p) => {
        const { h, around, r } = frame(p);
        const out = Math.hypot(across(around), up(h));
        const domed = edgeLift + (middleLift - edgeLift) * Math.max(0, 1 - out * out);
        if (!smooth) return domed;
        const [lowest, highest] = machined.lift;
        return Math.min(highest, Math.max(lowest, domed + machined.share * (smooth(across(around), up(h)) - r)));
      },
      machined: Boolean(smooth),
    };
  });
}

/**
 * `plates` laid out for the side of a body where x is above zero, with each also mirrored to the other side (its ways
 * round turned the other way), except those marked `middle`, which run across the middle and stand once.
 */
export function mirrored(plates) {
  return plates.flatMap((plate) => (plate.middle ? [plate] : [plate, { ...plate, around: [-plate.around[1], -plate.around[0]] }]));
}
