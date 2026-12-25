// A game's shot list for tools/browser/shots.sh, and the plain parts of taking it: checking a list, the address each
// shot loads, which shots share a page load, and where a crop falls. Runs in Node as it is (its types are stripped),
// so it uses no TypeScript that needs compiling.

export interface Viewport {
  width: number;
  height: number;
}

/** A function run in the page, with `window.game` as `game` and the step's `arg`; it can't reach anything outside it. */
export type PageFunction = (game: unknown, arg?: unknown) => unknown;

/**
 * One step of setting a shot up, each in game time, which stands still between steps and while a shot is taken:
 * - `send`: a command for the game's next step, through `window.game.send`;
 * - `run`: a function run in the page, with `arg`, awaited if it returns a promise;
 * - `wait` / `waitMs`: plays on for this many game seconds or milliseconds, at 60 frames a second however fast the
 *   GPU draws them, so the same steps always pose the same moment.
 */
export type Step =
  | { send: unknown }
  | { run: PageFunction; arg?: unknown }
  | { wait: number }
  | { waitMs: number };

/**
 * What part of the page a shot keeps, in CSS pixels: a fixed rectangle, or one `width` by `height` centred on the
 * point `around` returns (such as where the hero stands on screen), moved inside the page if it would run off it.
 */
export type Crop =
  | { x: number; y: number; width: number; height: number }
  | { around: PageFunction; arg?: unknown; width: number; height: number };

export interface Shot {
  name: string;
  viewport?: Viewport;
  /** Added to the list's query, such as camera flags: `pitch=40&fov=20`. */
  query?: string;
  steps?: Step[];
  crop?: Crop;
  /** How many times larger the saved picture is than the crop, smoothed, for small crops. */
  upscale?: number;
}

export interface ShotList {
  /** The page's path from the base address, such as `/unrecalled/arena/`. */
  page: string;
  /** The query every shot's page is loaded with, such as `debug`; a shot's own query is added to it. */
  query?: string;
  viewport: Viewport;
  /** Waited for, in the page, after each load: the game's ready to start once it returns true. */
  ready?: PageFunction;
  /** Run once after each load, such as starting the game. */
  start?: Step[];
  /** Run before every shot, such as putting things back as they were. */
  before?: Step[];
  shots: Shot[];
}

const STEP_KINDS = ['send', 'run', 'wait', 'waitMs'];

/** What's wrong with a shot list, one line each; none if it can be taken. */
export function shotListProblems(list: ShotList): string[] {
  const problems: string[] = [];
  if (typeof list.page !== 'string' || !list.page.startsWith('/')) problems.push('page: a path starting with /');
  problems.push(...viewportProblems('viewport', list.viewport));
  problems.push(...stepsProblems('start', list.start), ...stepsProblems('before', list.before));
  if (list.ready !== undefined && typeof list.ready !== 'function') problems.push('ready: a function');
  if (!Array.isArray(list.shots) || list.shots.length === 0) return [...problems, 'shots: at least one'];
  const names = new Set<string>();
  for (const [i, shot] of list.shots.entries()) {
    const where = `shots[${i}]${typeof shot.name === 'string' ? ` (${shot.name})` : ''}`;
    if (typeof shot.name !== 'string' || !/^[a-z0-9-]+$/.test(shot.name)) problems.push(`${where}: a name of a-z, 0-9 and -`);
    else if (names.has(shot.name)) problems.push(`${where}: a second shot of this name`);
    names.add(shot.name);
    if (shot.viewport !== undefined) problems.push(...viewportProblems(`${where}.viewport`, shot.viewport));
    problems.push(...stepsProblems(`${where}.steps`, shot.steps));
    if (shot.crop !== undefined) problems.push(...cropProblems(`${where}.crop`, shot.crop));
    if (shot.upscale !== undefined && !(isPositive(shot.upscale) && shot.upscale <= 8)) problems.push(`${where}.upscale: from above 0 to 8`);
    if (shot.upscale !== undefined && shot.crop === undefined) problems.push(`${where}.upscale: only with a crop`);
  }
  return problems;
}

function viewportProblems(where: string, viewport: Viewport | undefined): string[] {
  if (!viewport || !Number.isInteger(viewport.width) || !Number.isInteger(viewport.height) || viewport.width < 1 || viewport.height < 1) {
    return [`${where}: whole width and height above 0`];
  }
  return [];
}

function stepsProblems(where: string, steps: Step[] | undefined): string[] {
  if (steps === undefined) return [];
  if (!Array.isArray(steps)) return [`${where}: a list of steps`];
  return steps.flatMap((step, i) => {
    const kinds = Object.keys(step ?? {}).filter((key) => STEP_KINDS.includes(key));
    if (kinds.length !== 1) return [`${where}[${i}]: one of ${STEP_KINDS.join(', ')}`];
    if ('run' in step && typeof step.run !== 'function') return [`${where}[${i}].run: a function`];
    if ('wait' in step && !(step.wait >= 0)) return [`${where}[${i}].wait: seconds, 0 or more`];
    if ('waitMs' in step && !(step.waitMs >= 0)) return [`${where}[${i}].waitMs: milliseconds, 0 or more`];
    return [];
  });
}

function cropProblems(where: string, crop: Crop): string[] {
  if (!isPositive(crop.width) || !isPositive(crop.height)) return [`${where}: width and height above 0`];
  if ('around' in crop) return typeof crop.around === 'function' ? [] : [`${where}.around: a function`];
  if (!(crop.x >= 0) || !(crop.y >= 0)) return [`${where}: x and y, 0 or more`];
  return [];
}

const isPositive = (value: unknown): value is number => typeof value === 'number' && value > 0;

/** The address a shot loads: the base, the list's page, and the list's query with the shot's own. */
export function shotUrl(base: string, list: ShotList, shot: Shot): string {
  const query = [list.query, shot.query].filter(Boolean).join('&');
  return `${base.replace(/\/+$/, '')}${list.page}${query ? `?${query}` : ''}`;
}

/** The shots in the list's order, kept together by the address they load, so each address loads once. */
export function byPage(base: string, list: ShotList): { url: string; shots: Shot[] }[] {
  const pages = new Map<string, Shot[]>();
  for (const shot of list.shots) {
    const url = shotUrl(base, list, shot);
    pages.set(url, [...(pages.get(url) ?? []), shot]);
  }
  return [...pages].map(([url, shots]) => ({ url, shots }));
}

/** The rectangle `width` by `height` centred on `point`, moved inside the page where it would run off it, in whole pixels. */
export function cropAround(point: { x: number; y: number }, width: number, height: number, page: Viewport) {
  const w = Math.min(Math.round(width), page.width);
  const h = Math.min(Math.round(height), page.height);
  return {
    x: clamp(Math.round(point.x - w / 2), 0, page.width - w),
    y: clamp(Math.round(point.y - h / 2), 0, page.height - h),
    width: w,
    height: h,
  };
}

/** A fixed crop, cut to the page. */
export function cropWithin(crop: { x: number; y: number; width: number; height: number }, page: Viewport) {
  const x = Math.min(Math.round(crop.x), page.width - 1);
  const y = Math.min(Math.round(crop.y), page.height - 1);
  return { x, y, width: Math.min(Math.round(crop.width), page.width - x), height: Math.min(Math.round(crop.height), page.height - y) };
}

/** Game seconds as whole frames at 60 a second. */
export const framesFor = (seconds: number): number => Math.round(seconds * 60);

/** Only the shots named, in the list's order; all of them if none are. Unknown names are an error. */
export function pickShots(list: ShotList, names: string[]): ShotList {
  if (names.length === 0) return list;
  const unknown = names.filter((name) => !list.shots.some((shot) => shot.name === name));
  if (unknown.length) throw new Error(`No shot named ${unknown.join(', ')}`);
  return { ...list, shots: list.shots.filter((shot) => names.includes(shot.name)) };
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
