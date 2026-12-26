import { modelSize } from '../../engine/render/model-instancing';
import { ModelLibrary } from '../../engine/render/models';
import { SceneRenderer } from '../../engine/render/scene-renderer';
import { WorldLabels } from '../../engine/ui/world-labels';
import type { Level } from '../../engine/world/level';
import { BENCH_CLIP, benchLook, type BenchLookSettings } from './bench-look';
import { initialToggles, type BenchConfig, type BenchFrame, type BenchSubject, type BodyPart } from './config';
import {
  closenessToShow, closeUp, CLOSENESS_RANGE, facingFor, groundCloseness, groundTargetFor, panned, PITCH_RANGE, pixelsPerTile,
  QUICK_TURNS, USUAL_BONES, type QuickTurn, type WorldPoint,
} from './framing';
import { modelStats } from './model-stats';
import { BenchPanel } from './panel';
import { TurntableInput } from './turntable-input';
import { decodeView, encodeView, type BenchLight, type BenchView } from './view-state';

/** The bench shows no floating text; the labels it gives a game are for tags over things, such as a part's name. */
const NO_FLOATING_TEXT = { seconds: 0, rise: 0, fade: { from: 0, perSecond: 1 } };
/** The id a subject is drawn under, unless it says otherwise. */
const SUBJECT_ID = 'bench';
/** A whole subject is shown with this much room round it, against its height or its width, whichever is more. */
const WHOLE_ROOM = 1.3;
/** How fast a drag turns the subject, in radians a pixel, and tilts the camera, in degrees a pixel. */
const TURN_PER_PIXEL = 0.01;
const TILT_PER_PIXEL = 0.25;
/** How often the address is brought up to date with what's shown, and the readout with what it costs, in seconds. */
const SAVE_SECONDS = 0.3;
const READOUT_FRAMES = 15;

/**
 * The look bench: one subject at a time, drawn by the engine's renderer with the game's own look, models, level and
 * drawing, as the game draws it, under the game's camera, which the bench turns, tilts, zooms and pans. Its clip can be
 * played, held and scrubbed, and played slower, with everything the game draws on the bench; the light switched to a plain one; the game's dressing and toggles changed; and a model
 * reloaded in place when it's rebuilt.
 */
export class Bench {
  private readonly models = new ModelLibrary();
  private readonly settings: BenchLookSettings;
  private readonly look: ReturnType<typeof benchLook>;
  private readonly renderer: SceneRenderer;
  private readonly labels: WorldLabels;
  private readonly panel: BenchPanel;
  private view: BenchView;
  private level: Level | null = null;
  private draw: ((frame: BenchFrame) => void) | null = null;
  /** Seconds to move the subject's clip on by in the next frame, such as after a scrub or a figure made afresh. */
  private advance = 0;
  /** What a frame costs without the subject, measured once a level is shown. */
  private baseline: { calls: number; triangles: number } | null = null;
  private last = 0;
  /** Seconds on the bench's clock, which runs at its speed, for what flickers or pulses by the time. */
  private clock = 0;
  private frames = 0;
  private saveTimer = 0;
  private readonly bone: WorldPoint = { x: 0, y: 0, h: 0 };
  ready = false;

  constructor(canvas: HTMLCanvasElement, root: HTMLElement, private readonly config: BenchConfig) {
    const toggles = initialToggles(config.toggles);
    const first = config.subjects[0]!;
    this.view = decodeView(location.hash, {
      subject: first.name, clip: '', time: 0, playing: true, speed: 1, turn: QUICK_TURNS.front, pitch: config.look.camera.pitch,
      closeness: config.look.camera.closeness ?? 1, focus: { x: 0, y: 0, h: 0 }, light: 'game', dressed: true, toggles,
    });
    if (!this.subjectNamed(this.view.subject)) this.view.subject = first.name;
    this.settings = { light: this.view.light, dressed: this.view.dressed, clips: new Map() };
    this.look = benchLook(config.look, this.settings);
    this.renderer = new SceneRenderer(canvas, this.look, this.models, {
      ...config.look.camera, pitch: this.view.pitch, closeness: this.view.closeness, portrait: undefined, screenOffset: 0,
    });
    this.labels = new WorldLabels(root, NO_FLOATING_TEXT);
    this.panel = new BenchPanel(root, config.subjects.map((s) => s.name), config.toggles, {
      pickSubject: (name) => this.pickSubject(name, true),
      quickTurn: (turn) => this.quickTurn(turn),
      closeUp: (part) => this.closeUp(part),
      pickClip: (clip) => this.pickClip(clip),
      playOrPause: () => this.change({ playing: !this.view.playing }),
      pickSpeed: (speed) => this.change({ speed }),
      scrub: (seconds) => this.scrub(seconds),
      pickLight: (light) => this.pickLight(light),
      dress: (on) => this.dress(on),
      toggle: (id, value) => this.change({ toggles: { ...this.view.toggles, [id]: value } }),
    });
    new TurntableInput(canvas, {
      turn: (dx, dy) => this.change({
        turn: this.view.turn + dx * TURN_PER_PIXEL,
        pitch: Math.min(PITCH_RANGE[1], Math.max(PITCH_RANGE[0], this.view.pitch + dy * TILT_PER_PIXEL)),
      }),
      pan: (dx, dy) => this.change({
        focus: panned(this.view.focus, dx, dy, this.view.pitch, pixelsPerTile(this.view.closeness, this.camera(), innerWidth, innerHeight)),
      }),
      zoom: (factor) => this.change({
        closeness: Math.min(CLOSENESS_RANGE[1], Math.max(CLOSENESS_RANGE[0], this.view.closeness * factor)),
      }),
    });
    const fit = (): void => this.renderer.resize(innerWidth, innerHeight, devicePixelRatio);
    addEventListener('resize', fit);
    fit();
  }

  async start(): Promise<void> {
    await this.models.load(this.config.models);
    this.level = this.config.level();
    this.showLevel();
    this.draw = this.config.start?.({
      renderer: this.renderer, models: this.models, labels: this.labels,
      project: (x, y, height, out) => this.renderer.screenPosition(x, y, height, out),
    }) ?? null;
    const framed = location.hash.includes('z=');
    this.pickSubject(this.view.subject, !framed, this.view.clip, this.view.time);
    this.showAll();
    requestAnimationFrame((now) => this.frame(now));
    this.ready = true;
  }

  /** Reloads the models whose files are at `path`, keeping what's shown: the camera, the pose and the toggles. */
  async reload(path: string): Promise<string[]> {
    const names = Object.keys(this.config.models).filter((name) => this.config.models[name]!.split('?')[0]!.endsWith(path));
    if (names.length === 0) return [];
    const fresh = `v=${Date.now()}`;
    await this.models.load(Object.fromEntries(names.map((name) => [name, `${this.config.models[name]}?${fresh}`])));
    this.look.forget();
    this.pickSubject(this.view.subject, false, this.view.clip, this.view.time);
    return names;
  }

  /** Shows a line over the view for a few seconds, such as which models were reloaded. */
  flash(text: string): void {
    this.panel.flash(text);
  }

  private frame(now: number): void {
    const wallSeconds = (this.last ? Math.min(0.1, (now - this.last) / 1000) : 0) * this.view.speed;
    this.last = now;
    this.clock += wallSeconds;
    const subject = this.subjectNamed(this.view.subject)!;
    const duration = this.clipSeconds(subject);
    let frameSeconds = this.advance;
    this.advance = 0;
    if (this.view.playing) {
      frameSeconds += wallSeconds;
      this.view.time = duration > 0 ? (this.view.time + wallSeconds) % duration : 0;
    }
    const at = this.level!.start;
    const measuring = this.baseline === null;
    if (!measuring) this.drawSubject(subject, at, frameSeconds, wallSeconds);
    const ground = groundTargetFor(
      { x: at.x + this.view.focus.x, y: at.y + this.view.focus.y, h: this.view.focus.h }, this.view.pitch,
    );
    this.placeCamera();
    this.renderer.follow(ground.x, ground.y, 0, true);
    this.renderer.lightViewer(at.x, at.y);
    this.renderer.render(this.clock, frameSeconds);
    if (measuring) {
      this.baseline = this.renderer.stats();
      // The subject's figure went with that frame: it's made afresh at the pose it had.
      this.advance = this.view.time;
    }
    this.panel.showClip(this.view.time, duration, this.view.playing);
    if (this.frames++ % READOUT_FRAMES === 0) this.panel.showReadout(this.readout(subject));
    requestAnimationFrame((next) => this.frame(next));
  }

  private drawSubject(subject: BenchSubject, at: { x: number; y: number }, frameSeconds: number, wallSeconds: number): void {
    const actorId = subject.actorId ?? SUBJECT_ID;
    const { toggles } = this.view;
    if (subject.actor !== undefined) {
      const facing = facingFor(this.view.turn);
      this.renderer.setActor(actorId, subject.actor, at.x, at.y, facing.x, facing.y, {
        base: BENCH_CLIP, flash: 0, fade: 1, wearing: subject.wearing?.(toggles) ?? [],
      });
    }
    this.draw?.({ subject, toggles, x: at.x, y: at.y, actorId, frameSeconds, wallSeconds });
  }

  private pickSubject(name: string, frame: boolean, clip?: string, time = 0): void {
    const subject = this.subjectNamed(name);
    if (!subject) return;
    const clips = this.clipsOf(subject);
    const chosen = clip !== undefined && clips.some(([c]) => c === clip) ? clip : this.restingClip(subject, clips);
    if (subject.actor !== undefined && chosen) this.settings.clips.set(subject.actor, chosen);
    // A figure keeps the look it was made with, and subjects can share an id: each is made afresh.
    this.renderer.clearActors();
    this.view.subject = name;
    this.view.clip = chosen;
    this.view.time = Math.min(time, this.clipSeconds(subject));
    this.advance = this.view.time;
    this.panel.showSubject(name, clips, chosen);
    if (frame) this.frameWhole();
    this.save();
  }

  private pickClip(clip: string): void {
    const subject = this.subjectNamed(this.view.subject)!;
    if (subject.actor === undefined) return;
    this.settings.clips.set(subject.actor, clip);
    this.view.clip = clip;
    this.view.time = 0;
    this.renderer.clearActors();
    this.save();
  }

  /** Moves the clip to `seconds` in: on from where it is, or from the start of a figure made afresh to go back. */
  private scrub(seconds: number): void {
    if (seconds >= this.view.time) this.advance += seconds - this.view.time;
    else {
      this.renderer.clearActors();
      this.advance = seconds;
    }
    this.change({ time: seconds, playing: false });
  }

  private quickTurn(turn: QuickTurn): void {
    this.view.turn = QUICK_TURNS[turn];
    this.frameWhole();
  }

  private frameWhole(): void {
    const subject = this.subjectNamed(this.view.subject)!;
    const height = this.heightOf(subject);
    this.change({
      focus: { x: 0, y: 0, h: height / 2 },
      closeness: closenessToShow(Math.max(height, this.widthOf(subject)) * WHOLE_ROOM, innerWidth, innerHeight, this.camera()),
    });
  }

  /** Frames `part` of the subject by its bones as last drawn, or by a share of its height. */
  private closeUp(part: BodyPart): void {
    const subject = this.subjectNamed(this.view.subject)!;
    const at = this.level!.start;
    const bones = (subject.bones?.[part] ?? USUAL_BONES[part]).flatMap((name) => {
      if (!this.renderer.actorBone(subject.actorId ?? SUBJECT_ID, name, this.bone)) return [];
      return [{ x: this.bone.x - at.x, y: this.bone.y - at.y, h: this.bone.h }];
    });
    const { focus, span } = closeUp(part, this.heightOf(subject), bones);
    this.change({ focus, closeness: closenessToShow(span, innerWidth, innerHeight, this.camera()) });
  }

  private pickLight(light: BenchLight): void {
    this.settings.light = light;
    this.change({ light });
    this.showLevel();
  }

  private dress(on: boolean): void {
    this.settings.dressed = on;
    this.renderer.clearActors();
    this.advance = this.view.time;
    this.change({ dressed: on });
  }

  private showLevel(): void {
    this.renderer.showLevel(this.level!);
    this.baseline = null;
  }

  private change(changes: Partial<BenchView>): void {
    Object.assign(this.view, changes);
    this.showAll();
    this.save();
  }

  /** The game's camera as the bench has it now. */
  private camera() {
    return { ...this.renderer.cameraSettings, pitch: this.view.pitch };
  }

  /** Sets the engine's camera so the view's closeness holds where it looks, whatever the screen's size. */
  private placeCamera(): void {
    const closeness = groundCloseness(this.view.closeness, this.view.focus.h, this.camera(), innerWidth, innerHeight);
    const now = this.renderer.cameraSettings;
    if (now.pitch !== this.view.pitch || now.closeness !== closeness) this.renderer.setCamera({ pitch: this.view.pitch, closeness });
  }

  private showAll(): void {
    this.panel.showSettings(this.view.speed, this.view.light, this.view.dressed, this.view.toggles);
  }

  /** Keeps the address up to date with what's shown, now and then, so a reload or a link comes back to it. */
  private save(): void {
    if (this.saveTimer) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = 0;
      history.replaceState(null, '', `#${encodeView(this.view)}`);
    }, SAVE_SECONDS * 1000);
  }

  private subjectNamed(name: string): BenchSubject | undefined {
    return this.config.subjects.find((s) => s.name === name);
  }

  private modelOf(subject: BenchSubject): string | undefined {
    return subject.actor === undefined ? undefined : this.config.look.actor(subject.actor).model.name;
  }

  /** The subject's clips, each with the game's names for it. */
  private clipsOf(subject: BenchSubject): Array<[clip: string, label: string]> {
    const model = this.modelOf(subject);
    const template = model === undefined ? undefined : this.models.get(model);
    if (!template) return [];
    const named = Object.entries(this.config.look.actor(subject.actor!).model.animations);
    return template.animations.map(({ name }) => {
      const games = named.filter(([, clip]) => clip === name).map(([game]) => game);
      return [name, games.length ? `${name} (${games.join(', ')})` : name];
    });
  }

  /** The clip the subject rests in in its game, or its first. */
  private restingClip(subject: BenchSubject, clips: ReadonlyArray<[string, string]>): string {
    if (subject.actor === undefined || clips.length === 0) return '';
    const { animations, animator } = this.config.look.actor(subject.actor).model;
    const resting = animations[animator.rest];
    return clips.some(([clip]) => clip === resting) ? resting! : clips[0]![0];
  }

  private clipSeconds(subject: BenchSubject): number {
    const model = this.modelOf(subject);
    const clip = model === undefined ? undefined : this.models.get(model)?.animations.find((c) => c.name === this.view.clip);
    return clip?.duration ?? 0;
  }

  private heightOf(subject: BenchSubject): number {
    if (subject.actor === undefined) return subject.height!;
    const look = this.config.look.actor(subject.actor);
    return look.height + (look.hover?.height ?? 0);
  }

  /** How wide the subject's model is drawn, at its widest across the ground; 0 for one the game draws itself. */
  private widthOf(subject: BenchSubject): number {
    const model = this.modelOf(subject);
    const template = model === undefined ? undefined : this.models.get(model);
    if (!template) return 0;
    const size = modelSize(template);
    return (Math.max(size.x, size.z) * this.config.look.actor(subject.actor!).height) / template.height;
  }

  private readout(subject: BenchSubject): string {
    const frame = this.renderer.stats();
    const lines: string[] = [];
    const model = this.modelOf(subject);
    const template = model === undefined ? undefined : this.models.get(model);
    if (template) {
      const own = modelStats(template.scene);
      lines.push(
        `${model}.glb: ${own.triangles.toLocaleString()} triangles, ${own.drawCalls} draw calls`,
        `${own.materials.length} materials: ${own.materials.join(', ')}`,
      );
    }
    if (this.baseline) {
      lines.push(
        `Drawn, with shadows and dressing: +${frame.calls - this.baseline.calls} calls, ` +
          `+${(frame.triangles - this.baseline.triangles).toLocaleString()} triangles`,
      );
    }
    lines.push(`Whole frame: ${frame.calls} calls, ${frame.triangles.toLocaleString()} triangles`);
    return lines.join('\n');
  }
}
