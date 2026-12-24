import { describe, expect, it } from 'vitest';
import { slimmedPoint } from './model-slim.mjs';

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const UP = [0, 1, 0];
const close = (actual: number[], expected: number[]): void => actual.forEach((v, k) => expect(v).toBeCloseTo(expected[k]!, 6));

describe('slimmedPoint', () => {
  it('pulls a point that share of the way in towards its bone, keeping how far along the bone it is', () => {
    close(slimmedPoint([0.1, 0.5, -0.2], [{ weight: 1, toBone: IDENTITY, axis: UP }], 0.2), [0.08, 0.5, -0.16]);
  });

  it('leaves a point on the bone where it is', () => {
    close(slimmedPoint([0, 0.7, 0], [{ weight: 1, toBone: IDENTITY, axis: UP }], 0.5), [0, 0.7, 0]);
  });

  it('pulls towards the line the bone points along, wherever it sits', () => {
    // A bone at x = 2, pointing along x: its inverse bind matrix moves points back by 2.
    const atTwo = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -2, 0, 0, 1];
    close(slimmedPoint([3, 0.1, 0], [{ weight: 1, toBone: atTwo, axis: [1, 0, 0] }], 0.5), [3, 0.05, 0]);
  });

  it('works in the bone\'s own scale, so a bone bound at a scale moves the skin in the model\'s metres', () => {
    // A bone whose space is a hundredth of the model's, as a rig exported in centimetres is.
    const centimetres = [100, 0, 0, 0, 0, 100, 0, 0, 0, 0, 100, 0, 0, 0, 0, 1];
    close(slimmedPoint([0.1, 0.3, 0], [{ weight: 1, toBone: centimetres, axis: UP }], 0.2), [0.08, 0.3, 0]);
  });

  it('moves a point skinned partly to a slimmed bone only that part of the way', () => {
    close(slimmedPoint([0.1, 0, 0], [{ weight: 0.5, toBone: IDENTITY, axis: UP }], 0.2), [0.09, 0, 0]);
  });

  it('blends the pulls of two bones by their weights', () => {
    const atOne = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 1];
    const influences = [{ weight: 0.5, toBone: IDENTITY, axis: UP }, { weight: 0.5, toBone: atOne, axis: UP }];
    // Halfway between bones at x = 0 and x = 1, the two pulls cancel out.
    close(slimmedPoint([0.5, 0, 0], influences, 0.4), [0.5, 0, 0]);
  });
});
