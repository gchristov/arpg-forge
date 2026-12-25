import { expect, it } from 'vitest';
import { shotListProblems, type ShotList } from '../../tools/browser/shot-list';

// The shot list is plain JavaScript, for Node to load as it is, so it has no types to import.
const shots = ((await import('./shots.mjs' as string)) as { default: ShotList }).default;

it('has a shot list tools/browser/shots.sh can take', () => {
  expect(shotListProblems(shots)).toEqual([]);
});
