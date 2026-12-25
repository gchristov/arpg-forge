import { describe, expect, it } from 'vitest';
import { configProblems } from '../../tools/bench/config';
import bench from './bench';

describe('Unrecalled\'s look bench', () => {
  it('shows only looks the game has, with models that were built', () => {
    expect(configProblems({
      subjects: bench.subjects,
      toggles: bench.toggles,
      modelNames: Object.keys(bench.models),
      modelOf: (actor) => bench.look.actor(actor).model.name,
    })).toEqual([]);
  });
});
