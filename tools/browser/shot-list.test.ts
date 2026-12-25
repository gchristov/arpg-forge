import { describe, expect, it } from 'vitest';
import { byPage, cropAround, cropWithin, framesFor, pickShots, shotListProblems, shotUrl, type ShotList } from './shot-list';

const list = (changes: Partial<ShotList> = {}): ShotList => ({
  page: '/game/',
  query: 'debug',
  viewport: { width: 800, height: 600 },
  shots: [{ name: 'front' }, { name: 'side', query: 'pitch=30' }, { name: 'back' }],
  ...changes,
});

describe('shotListProblems', () => {
  it('finds none in a good list', () => {
    expect(shotListProblems(list())).toEqual([]);
  });

  it('names each problem with where it is', () => {
    const problems = shotListProblems(list({
      page: 'game',
      viewport: { width: 0, height: 600 },
      shots: [
        { name: 'Front shot' },
        { name: 'a', crop: { x: 0, y: 0, width: 0, height: 10 } },
        { name: 'a', upscale: 2 },
        { name: 'b', steps: [{ wait: -1 }, { send: {}, wait: 1 } as never, { run: 'no' } as never] },
      ],
    }));
    expect(problems).toEqual([
      'page: a path starting with /',
      'viewport: whole width and height above 0',
      'shots[0] (Front shot): a name of a-z, 0-9 and -',
      'shots[1] (a).crop: width and height above 0',
      'shots[2] (a): a second shot of this name',
      'shots[2] (a).upscale: only with a crop',
      'shots[3] (b).steps[0].wait: seconds, 0 or more',
      'shots[3] (b).steps[1]: one of send, run, wait, waitMs',
      'shots[3] (b).steps[2].run: a function',
    ]);
  });

  it('wants at least one shot', () => {
    expect(shotListProblems(list({ shots: [] }))).toEqual(['shots: at least one']);
  });
});

describe('shotUrl and byPage', () => {
  it('joins the base, the page and both queries', () => {
    expect(shotUrl('http://localhost:4173/', list(), { name: 'side', query: 'pitch=30' }))
      .toBe('http://localhost:4173/game/?debug&pitch=30');
    expect(shotUrl('https://x.io/pr-1', list({ query: undefined }), { name: 'front' })).toBe('https://x.io/pr-1/game/');
  });

  it('loads each address once, keeping the shots’ order within it', () => {
    expect(byPage('http://h', list()).map((p) => [p.url, p.shots.map((s) => s.name)])).toEqual([
      ['http://h/game/?debug', ['front', 'back']],
      ['http://h/game/?debug&pitch=30', ['side']],
    ]);
  });
});

describe('crops', () => {
  const page = { width: 800, height: 600 };

  it('centres on the point', () => {
    expect(cropAround({ x: 400, y: 300 }, 200, 100, page)).toEqual({ x: 300, y: 250, width: 200, height: 100 });
  });

  it('moves inside the page near an edge, and shrinks to it when larger', () => {
    expect(cropAround({ x: 10, y: 590 }, 200, 100, page)).toEqual({ x: 0, y: 500, width: 200, height: 100 });
    expect(cropAround({ x: 400, y: 300 }, 1000, 100, page)).toEqual({ x: 0, y: 250, width: 800, height: 100 });
  });

  it('cuts a fixed crop to the page', () => {
    expect(cropWithin({ x: 700, y: 500, width: 200, height: 200 }, page)).toEqual({ x: 700, y: 500, width: 100, height: 100 });
  });
});

describe('framesFor and pickShots', () => {
  it('counts frames at 60 a second', () => {
    expect(framesFor(0.18)).toBe(11);
    expect(framesFor(1)).toBe(60);
  });

  it('keeps only the shots named, in the list’s order, and refuses unknown names', () => {
    expect(pickShots(list(), ['back', 'front']).shots.map((s) => s.name)).toEqual(['front', 'back']);
    expect(pickShots(list(), []).shots).toHaveLength(3);
    expect(() => pickShots(list(), ['top'])).toThrow('No shot named top');
  });
});
