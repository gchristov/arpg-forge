import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The headless layers, so rules can be tested, replayed and run at a fixed rate: the engine's core and world, and each game's rules. */
const GAMES = readdirSync('games', { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join('games', e.name));
const ENGINE_PURE = [join('engine', 'core'), join('engine', 'world')];
const PURE_LAYERS = [...ENGINE_PURE, ...GAMES.map((game) => join(game, 'rules'))];
const FORBIDDEN = [
  { pattern: /from ['"]three/, what: 'Three.js' },
  { pattern: /\b(window|document|navigator|localStorage|requestAnimationFrame)\b/, what: 'browser APIs' },
  { pattern: /\b(Math\.random|Date\.now|performance\.now)\b/, what: 'unseeded randomness or the clock' },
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

  it('keeps gameplay words out of the engine, which knows nothing about what a game is about', () => {
    const words = /\b(hero|heroes|enemy|enemies|boss|bosses|quest|quests|weapon|weapons|skill|skills|loot|npc|npcs|telegraph|telegraphs)\b/i;
    // Names are split into words first, so `setHero` and `HERO_OFFSET` are caught as well as `hero`.
    const split = (line: string) => line.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
    const problems = codeFiles('engine').flatMap((file) => readFileSync(file, 'utf8').split('\n').map(split)
      .flatMap((line, i) => (words.test(line) ? [`${file}:${i + 1} says "${line.match(words)![0]}"`] : [])));
    expect(problems).toEqual([]);
  });

  it('keeps each game out of every other game', () => {
    const problems = codeFiles('games').flatMap((file) => {
      const game = file.split(sep)[1];
      return importsOf(file).filter((to) => to.startsWith(`games${sep}`) && to.split(sep)[1] !== game).map((to) => `${file} imports ${to}`);
    });
    expect(problems).toEqual([]);
  });

  for (const layer of PURE_LAYERS) {
    it(`keeps ${layer} free of the browser, Three.js, the clock and outer layers`, () => {
      const problems = sourceFiles(layer).flatMap((file) => {
        const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        const outer = importsOf(file).filter((to) => !to.startsWith(layer) && !ENGINE_PURE.some((inner) => to.startsWith(inner)));
        return [...FORBIDDEN.filter((f) => f.pattern.test(text)).map((f) => `${file} uses ${f.what}`), ...outer.map((to) => `${file} imports ${to}`)];
      });
      expect(problems).toEqual([]);
    });
  }
});
