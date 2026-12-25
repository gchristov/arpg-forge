import { Bench } from './bench';
import { configProblems, type BenchConfig } from './config';

/** Each game's bench, by the folder it's in, loaded only when it's asked for. */
const BENCHES = import.meta.glob<{ default: BenchConfig }>('../../games/*/bench.ts');
const benchOf = (game: string) => BENCHES[`../../games/${game}/bench.ts`];
const gameOf = (path: string): string => path.split('/').at(-2)!;

const root = document.getElementById('bench')!;
const game = new URLSearchParams(location.search).get('game') ?? '';
const load = benchOf(game);

if (!load) listGames();
else void start(load);

/** Without a game, or with one that has no bench, a list of those that have one. */
function listGames(): void {
  const list = document.createElement('ul');
  list.className = 'games';
  for (const path of Object.keys(BENCHES)) {
    const item = document.createElement('li');
    item.append(Object.assign(document.createElement('a'), { href: `?game=${gameOf(path)}`, textContent: gameOf(path) }));
    list.append(item);
  }
  root.append(Object.assign(document.createElement('h1'), { textContent: game ? `No bench for "${game}"` : 'Look bench' }), list);
}

async function start(loadConfig: () => Promise<{ default: BenchConfig }>): Promise<void> {
  const config = (await loadConfig()).default;
  const problems = configProblems({
    subjects: config.subjects,
    toggles: config.toggles,
    modelNames: Object.keys(config.models),
    modelOf: (actor) => config.look.actor(actor)?.model?.name,
  });
  if (problems.length) {
    console.error(`The bench for ${game} can't be shown:\n${problems.join('\n')}`);
    root.append(Object.assign(document.createElement('pre'), { className: 'problems', textContent: problems.join('\n') }));
    return;
  }
  const canvas = document.createElement('canvas');
  root.append(canvas);
  const bench = new Bench(canvas, root, config);
  Object.assign(window, { bench });
  await bench.start();

  // While the dev server runs, a rebuilt model is reloaded in place (`vite.config.ts`'s `modelReload`).
  import.meta.hot?.on('model-changed', async ({ path }: { path: string }) => {
    const started = performance.now();
    const names = await bench.reload(path);
    if (names.length) bench.flash(`Reloaded ${names.join(', ')} in ${Math.round(performance.now() - started)} ms`);
  });
}
