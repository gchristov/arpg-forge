import { relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * Each game's short address, such as `/ashen-hollow/`, and the folder its build lives in; a game's other pages too, and
 * the look bench's.
 */
const GAMES: Record<string, string> = {
  'ashen-hollow': 'games/ashen-hollow/',
  unrecalled: 'games/unrecalled/',
  'unrecalled/arena': 'games/unrecalled/arena/',
  bench: 'tools/bench/',
};

/** Every page, by its name in the build. */
const PAGES: Record<string, string> = {
  index: 'index.html',
  'ashen-hollow': 'games/ashen-hollow/index.html',
  unrecalled: 'games/unrecalled/index.html',
  'unrecalled-arena': 'games/unrecalled/arena/index.html',
  bench: 'tools/bench/index.html',
};
const BENCH_PAGE = PAGES.bench!;

/** A page that sends the visitor on to the game, keeping any `?query` and `#hash`. */
function redirectPage(to: string): string {
  return `<!doctype html><meta charset="utf-8"><title>Loading…</title>
<script>location.replace(${JSON.stringify(to)} + location.search + location.hash)</script>
<meta http-equiv="refresh" content="0;url=${to}">`;
}

/**
 * Serves each game at a short address. A redirect rather than moving the game's build, since its pages and assets
 * are linked by relative paths from where they're built.
 */
function gameAddresses(): Plugin {
  return {
    name: 'game-addresses',
    generateBundle() {
      for (const [game, folder] of Object.entries(GAMES)) {
        const up = '../'.repeat(game.split('/').length);
        this.emitFile({ type: 'asset', fileName: `${game}/index.html`, source: redirectPage(`${up}${folder}`) });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const game = (req.url ?? '').split(/[?#]/)[0]!.replace(/^\/|\/$/g, '');
        const folder = GAMES[game];
        if (!folder) return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(redirectPage(`/${folder}`));
      });
    },
  };
}

/**
 * While the dev server runs, a model rebuilt on disk is sent to the look bench, which reloads it in place, keeping what
 * it shows, rather than the whole page reloading; the games' pages reload as a whole.
 */
function modelReload(): Plugin {
  return {
    name: 'model-reload',
    hotUpdate({ file }) {
      if (this.environment.name !== 'client' || !file.endsWith('.glb')) return;
      const path = `/${relative(this.environment.config.root, file).split(sep).join('/')}`;
      this.environment.hot.send({ type: 'custom', event: 'model-changed', data: { path } });
      for (const page of Object.values(PAGES)) {
        if (page !== BENCH_PAGE && page !== PAGES.index) this.environment.hot.send({ type: 'full-reload', path: `/${page}` });
      }
      return [];
    },
  };
}

export default defineConfig({
  // Relative asset paths, so a build works from any folder, including GitHub Pages under /arpg-forge/.
  base: './',
  plugins: [gameAddresses(), modelReload()],
  build: {
    rollupOptions: { input: PAGES },
  },
  // Listen on all interfaces, so the servers are reachable from outside the Docker container.
  server: { host: true, port: 5173, strictPort: true },
  preview: { host: true, port: 4173, strictPort: true },
  test: {
    include: ['engine/**/*.test.ts', 'games/**/*.test.ts', 'tools/**/*.test.ts', 'tests/**/*.test.ts'],
    passWithNoTests: true,
  },
});
