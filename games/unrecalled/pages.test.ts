import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('Unrecalled\'s pages', () => {
  it('serves the arena at its own address with the same page as the game, one folder down', () => {
    expect(page('./arena/index.html')).toBe(page('./index.html').replaceAll('"./', '"../'));
  });
});
