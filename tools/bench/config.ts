import type { Look } from '../../engine/render/look';
import type { ModelLibrary } from '../../engine/render/models';
import type { SceneRenderer } from '../../engine/render/scene-renderer';
import type { Project, WorldLabels } from '../../engine/ui/world-labels';
import type { Level } from '../../engine/world/level';

/** The close-ups the bench frames on a subject's bones. */
export type BodyPart = 'feet' | 'hands' | 'leftArm' | 'head';

/**
 * One thing the bench shows, such as a character, a machine or a part. With `actor`, the bench draws it as the game
 * draws an actor of that look (`SceneRenderer.setActor`), turned, posed and played as the bench's controls say; without
 * one, the game draws it itself in its `BenchConfig.start` drawing, and the bench only frames it, `height` tiles tall.
 */
export interface BenchSubject {
  name: string;
  actor?: string;
  height?: number;
  /** The id the bench draws it under, for game code that finds an actor by its id, such as by its bones. */
  actorId?: string;
  /** The look's `worn` models it has on, by the game's toggles. */
  wearing?(toggles: ToggleValues): readonly string[];
  /** The bones each close-up frames, if the model has them; otherwise a close-up frames a share of its height. */
  bones?: Partial<Record<BodyPart, readonly string[]>>;
}

/**
 * A switch (0 off, 1 on), a slider, a choice (its value the index of the option picked) or a button (its value counting
 * the presses, so the game sees a press as a change) of the game's own, such as a part worn or how worn it is.
 */
export type BenchToggle =
  | { id: string; label: string; kind: 'switch'; initial: 0 | 1 }
  | { id: string; label: string; kind: 'slider'; initial: number; min: number; max: number; step: number }
  | { id: string; label: string; kind: 'choice'; options: readonly string[]; initial: number }
  | { id: string; label: string; kind: 'button' };

export type ToggleValues = Readonly<Record<string, number>>;

/** What the bench gives a game's drawing: the renderer the game's code draws through, and what labels it. */
export interface BenchStage {
  renderer: SceneRenderer;
  models: ModelLibrary;
  labels: WorldLabels;
  project: Project;
}

/**
 * Each frame, what's shown and where: the subject at (`x`, `y`), drawn under `actorId`, the game's toggles, and how
 * long the frame is on the subject's clock (`frameSeconds`, 0 while its animation is held still) and on the bench's
 * (`wallSeconds`, for things that ease to a toggle even while it's held). Both are slowed by the bench's speed, so
 * whatever the game draws by them plays in slow motion with the clip.
 */
export interface BenchFrame {
  subject: BenchSubject;
  toggles: ToggleValues;
  x: number;
  y: number;
  actorId: string;
  frameSeconds: number;
  wallSeconds: number;
}

/**
 * A game's bench, in `games/<name>/bench.ts` as its default export: its look and models as its game loads them, the
 * level its subjects stand on (lit as the game lights it), what can be shown, the game's toggles, and `start`, which
 * sets up the game's own drawing once the renderer exists and returns what it draws each frame, such as the look it
 * eases onto a character or a part lying on the floor.
 */
export interface BenchConfig {
  look: Look;
  models: Record<string, string>;
  level(): Level;
  subjects: readonly BenchSubject[];
  toggles: readonly BenchToggle[];
  start?(stage: BenchStage): (frame: BenchFrame) => void;
}

/** What's wrong with a bench's config, each as a line to show; empty when it can be shown. */
export function configProblems(config: {
  subjects: readonly BenchSubject[];
  toggles: readonly BenchToggle[];
  modelNames: readonly string[];
  /** The model an actor look draws, or undefined for a look the game doesn't have. */
  modelOf(actor: string): string | undefined;
}): string[] {
  const problems: string[] = [];
  if (config.subjects.length === 0) problems.push('It has nothing to show: add a subject.');
  for (const name of repeated(config.subjects.map((s) => s.name))) problems.push(`Two subjects are called "${name}".`);
  for (const subject of config.subjects) {
    if (subject.actor === undefined) {
      if (!(subject.height! > 0)) problems.push(`"${subject.name}" is drawn by the game, so it needs a height to frame it by.`);
      continue;
    }
    const model = config.modelOf(subject.actor);
    if (model === undefined) problems.push(`"${subject.name}" is drawn as "${subject.actor}", which the look doesn't have.`);
    else if (!config.modelNames.includes(model)) problems.push(`"${subject.name}" is drawn with the model "${model}", which isn't built.`);
  }
  for (const id of repeated(config.toggles.map((t) => t.id))) problems.push(`Two toggles have the id "${id}".`);
  for (const toggle of config.toggles) {
    if (toggle.kind === 'choice' && !Number.isInteger(toggle.initial)) problems.push(`"${toggle.label}" starts between its options.`);
    if (toggle.kind === 'choice' && !(toggle.initial >= 0 && toggle.initial < toggle.options.length)) {
      problems.push(`"${toggle.label}" starts outside its options.`);
    }
    if (toggle.kind !== 'slider') continue;
    if (!(toggle.min < toggle.max)) problems.push(`"${toggle.label}" goes from ${toggle.min} to ${toggle.max}.`);
    else if (toggle.initial < toggle.min || toggle.initial > toggle.max) problems.push(`"${toggle.label}" starts outside its range.`);
    if (!(toggle.step > 0)) problems.push(`"${toggle.label}" needs a step above 0.`);
  }
  return problems;
}

/** The toggles as they start. */
export function initialToggles(toggles: readonly BenchToggle[]): Record<string, number> {
  return Object.fromEntries(toggles.map((t) => [t.id, t.kind === 'button' ? 0 : t.initial]));
}

function repeated(names: readonly string[]): string[] {
  return [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
}
