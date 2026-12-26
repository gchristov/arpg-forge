import { Bench } from './bench';
import { configProblems, type BenchConfig } from './config';

/** Each game's bench, by the folder it's in, loaded only when it's picked. */
const BENCHES = import.meta.glob<{ default: BenchConfig }>('../../games/*/bench.ts');
const gameOf = (path: string): string => path.split('/').at(-2)!;

const root = document.getElementById('bench')!;
const games = Object.keys(BENCHES).map((path) => ({ name: gameOf(path), load: BENCHES[path]! }));

if (games.length === 1) void start(games[0]!.name, games[0]!.load);
else pickGame();

/** With more than one game's bench, a list of them to pick from; the page's address stays as it is. */
function pickGame(): void {
  const list = document.createElement('ul');
  list.className = 'games';
  for (const { name, load } of games) {
    const pick = Object.assign(document.createElement('button'), { textContent: name });
    pick.addEventListener('click', () => {
      root.replaceChildren();
      void start(name, load);
    });
    const item = document.createElement('li');
    item.append(pick);
    list.append(item);
  }
  root.append(Object.assign(document.createElement('h1'), { textContent: 'Look bench' }), list);
}

async function start(game: string, loadConfig: () => Promise<{ default: BenchConfig }>): Promise<void> {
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
