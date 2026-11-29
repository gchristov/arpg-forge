import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The rules layers run headless, so they can be tested, replayed and run at a fixed rate. */
const PURE_LAYERS = ['engine/core', 'engine/world', 'engine/sim', 'games/unrecalled/rules'];
/** Games that own all their gameplay and so use none of the engine's old shared rules, play or drawing. */
const OWN_RULES = ['games/unrecalled'];
const SHARED_GAMEPLAY = [join('engine', 'sim'), ...['shared-play', 'world-view', 'tap-command', 'enemy-sight'].map((f) => join('engine', 'game', f))];
const FORBIDDEN = [
  { pattern: /from ['"]three/, what: 'Three.js' },
  { pattern: /\b(window|document|navigator|localStorage|requestAnimationFrame)\b/, what: 'browser APIs' },
  { pattern: /\b(Math\.random|Date\.now|performance\.now)\b/, what: 'unseeded randomness or the clock' },
  { pattern: /from ['"]\.\.\/(render|ui|input|audio|shell|platform)\b/, what: 'presentation or platform code' },
];

function sourceFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return e.name.endsWith('.ts') && !e.name.endsWith('.test.ts') ? [path] : [];
  });
}

/** Every source file, tests included. */
function codeFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => join(dir, f));
}

/** Where a file's relative imports point, from the repo's root. */
function importsOf(file: string): string[] {
  return [...readFileSync(file, 'utf8').matchAll(/from ['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => normalize(join(dirname(file), m[1]!)));
}

describe('architecture', () => {
  it('keeps browser storage behind the Platform interface', () => {
    const problems = ['engine', 'games'].flatMap(sourceFiles)
      .filter((file) => !file.startsWith(join('engine', 'platform')))
      .filter((file) => /\b(localStorage|sessionStorage|indexedDB)\b/.test(readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
      .map((file) => `${file} uses browser storage directly`);
    expect(problems).toEqual([]);
  });

  it('keeps the engine free of any game', () => {
    const problems = sourceFiles('engine')
      .filter((file) => /['"](\.\.\/)+games\//.test(readFileSync(file, 'utf8')))
      .map((file) => `${file} imports a game`);
    expect(problems).toEqual([]);
  });

  it('keeps each game out of every other game', () => {
    const problems = codeFiles('games').flatMap((file) => {
      const game = file.split(sep)[1];
      return importsOf(file).filter((to) => to.startsWith(`games${sep}`) && to.split(sep)[1] !== game).map((to) => `${file} imports ${to}`);
    });
    expect(problems).toEqual([]);
  });

  for (const game of OWN_RULES) {
    it(`keeps ${game} on its own rules`, () => {
      const problems = codeFiles(game).flatMap((file) =>
        importsOf(file).filter((to) => SHARED_GAMEPLAY.some((shared) => to.startsWith(shared))).map((to) => `${file} uses the engine's shared gameplay in ${to}`));
      expect(problems).toEqual([]);
    });
  }

  for (const layer of PURE_LAYERS) {
    it(`keeps ${layer} free of the browser, Three.js, the clock and outer layers`, () => {
      const problems = sourceFiles(layer).flatMap((file) => {
        const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        return FORBIDDEN.filter((f) => f.pattern.test(text)).map((f) => `${file} uses ${f.what}`);
      });
      expect(problems).toEqual([]);
    });
  }
});
