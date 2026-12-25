import { describe, expect, it } from 'vitest';
import { configProblems, initialToggles, type BenchSubject, type BenchToggle } from './config';

const MODELS: Record<string, string> = { hero: 'hero', crawler: 'crawler', ghost: 'ghost' };

const problemsOf = (subjects: BenchSubject[], toggles: BenchToggle[] = [], built = ['hero', 'crawler']) =>
  configProblems({ subjects, toggles, modelNames: built, modelOf: (actor) => MODELS[actor] });

describe('a bench config', () => {
  it('can be shown with subjects whose models are built and toggles that make sense', () => {
    expect(problemsOf(
      [{ name: 'Hero', actor: 'hero' }, { name: 'Crawler', actor: 'crawler' }, { name: 'Drop', height: 1 }],
      [
        { id: 'on', label: 'On', kind: 'switch', initial: 1 },
        { id: 'wear', label: 'Wear', kind: 'slider', initial: 0, min: 0, max: 1, step: 0.1 },
      ],
    )).toEqual([]);
  });

  it('needs something to show', () => {
    expect(problemsOf([])).toHaveLength(1);
  });

  it('catches two subjects of one name', () => {
    expect(problemsOf([{ name: 'Hero', actor: 'hero' }, { name: 'Hero', actor: 'crawler' }])).toEqual(['Two subjects are called "Hero".']);
  });

  it('catches a look the game lacks and a model that is not built', () => {
    expect(problemsOf([{ name: 'Nobody', actor: 'nobody' }, { name: 'Ghost', actor: 'ghost' }])).toHaveLength(2);
  });

  it('needs a height for a subject the game draws itself', () => {
    expect(problemsOf([{ name: 'Drop' }])).toHaveLength(1);
  });

  it('catches toggles sharing an id and sliders without a range, a step or a start inside it', () => {
    const slider = { label: 'S', kind: 'slider', step: 0.1 } as const;
    expect(problemsOf([{ name: 'Hero', actor: 'hero' }], [
      { id: 'a', label: 'A', kind: 'switch', initial: 0 },
      { id: 'a', label: 'B', kind: 'switch', initial: 0 },
      { ...slider, id: 'backwards', initial: 0, min: 1, max: 0 },
      { ...slider, id: 'outside', initial: 2, min: 0, max: 1 },
      { ...slider, id: 'still', initial: 0, min: 0, max: 1, step: 0 },
    ])).toHaveLength(4);
  });

  it('starts each toggle at its initial value', () => {
    expect(initialToggles([
      { id: 'on', label: 'On', kind: 'switch', initial: 1 },
      { id: 'wear', label: 'Wear', kind: 'slider', initial: 0.3, min: 0, max: 1, step: 0.1 },
    ])).toEqual({ on: 1, wear: 0.3 });
  });
});
