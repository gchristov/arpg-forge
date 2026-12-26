import type { BenchToggle, BodyPart } from './config';
import type { QuickTurn } from './framing';
import { BENCH_SPEEDS, type BenchLight } from './view-state';

/** What the panel's controls ask the bench to do. */
export interface PanelActions {
  pickSubject(name: string): void;
  quickTurn(turn: QuickTurn): void;
  closeUp(part: BodyPart): void;
  pickClip(clip: string): void;
  playOrPause(): void;
  pickSpeed(speed: number): void;
  scrub(seconds: number): void;
  pickLight(light: BenchLight): void;
  dress(on: boolean): void;
  toggle(id: string, value: number): void;
}

const QUICK_TURNS: Array<[QuickTurn, string]> = [['front', 'Front'], ['threeQuarter', '¾'], ['side', 'Side'], ['back', 'Back']];
const CLOSE_UPS: Array<[BodyPart, string]> = [['feet', 'Feet'], ['hands', 'Hands'], ['leftArm', 'Left arm'], ['head', 'Head']];

/**
 * The bench's controls, a column over the left of the view that folds away on a small screen: the subject, quick
 * views, its clip with play, pause and a scrub bar, how fast it plays, the light, the game's dressing, the game's toggles, and what the
 * subject costs to draw.
 */
export class BenchPanel {
  private readonly subject: HTMLSelectElement;
  private readonly clip: HTMLSelectElement;
  private readonly play: HTMLButtonElement;
  private readonly scrubBar: HTMLInputElement;
  private readonly time: HTMLElement;
  private readonly speed: HTMLSelectElement;
  private readonly light: HTMLSelectElement;
  private readonly dressed: HTMLInputElement;
  private readonly toggles = new Map<string, HTMLInputElement | HTMLSelectElement>();
  private readonly readout: HTMLElement;
  private readonly note: HTMLElement;
  private noteTimer = 0;

  constructor(root: HTMLElement, subjects: readonly string[], toggles: readonly BenchToggle[], actions: PanelActions) {
    const panel = element('details', 'panel');
    panel.open = innerWidth >= 700;
    panel.append(element('summary', '', 'Bench'));
    root.append(panel);
    const row = (label: string, ...controls: HTMLElement[]) => {
      const line = element('div', 'row');
      line.append(element('span', 'label', label), ...controls);
      panel.append(line);
      return line;
    };

    this.subject = select(subjects.map((s) => [s, s]), (value) => actions.pickSubject(value));
    row('Model', this.subject);
    row('View', ...QUICK_TURNS.map(([turn, label]) => button(label, () => actions.quickTurn(turn))));
    row('Close', ...CLOSE_UPS.map(([part, label]) => button(label, () => actions.closeUp(part))));

    this.clip = select([], (value) => actions.pickClip(value));
    row('Clip', this.clip);
    this.play = button('Pause', () => actions.playOrPause());
    this.scrubBar = Object.assign(element('input', 'scrub'), { type: 'range', min: '0', max: '1', step: '0.001', value: '0' });
    this.scrubBar.addEventListener('input', () => actions.scrub(Number(this.scrubBar.value)));
    this.time = element('span', 'time', '0.00 s');
    row('', this.play, this.scrubBar, this.time);
    this.speed = select(BENCH_SPEEDS.map((speed) => [String(speed), `${speed}×`]), (value) => actions.pickSpeed(Number(value)));
    row('Speed', this.speed);

    this.light = select([['game', 'Game light'], ['plain', 'Plain light']], (value) => actions.pickLight(value as BenchLight));
    this.dressed = checkbox((on) => actions.dress(on));
    row('Light', this.light, labelled(this.dressed, 'Game dressing'));

    for (const toggle of toggles) {
      if (toggle.kind === 'switch') {
        const box = checkbox((on) => actions.toggle(toggle.id, on ? 1 : 0));
        this.toggles.set(toggle.id, box);
        row('', labelled(box, toggle.label));
      } else if (toggle.kind === 'choice') {
        const picker = select(toggle.options.map((option, i) => [String(i), option]), (value) => actions.toggle(toggle.id, Number(value)));
        this.toggles.set(toggle.id, picker);
        row(toggle.label, picker);
      } else if (toggle.kind === 'button') {
        let presses = 0;
        // An action plays on the model, so the panel folds away to show it.
        row('', button(toggle.label, () => {
          panel.open = false;
          actions.toggle(toggle.id, ++presses);
        }));
      } else {
        const slider = Object.assign(element('input', 'slider'), {
          type: 'range', min: String(toggle.min), max: String(toggle.max), step: String(toggle.step),
        });
        slider.addEventListener('input', () => actions.toggle(toggle.id, Number(slider.value)));
        this.toggles.set(toggle.id, slider);
        row(toggle.label, slider);
      }
    }

    this.readout = element('pre', 'readout');
    panel.append(this.readout);
    this.note = element('div', 'note');
    root.append(this.note);
  }

  showSubject(name: string, clips: ReadonlyArray<[clip: string, label: string]>, clip: string): void {
    this.subject.value = name;
    this.clip.replaceChildren(...clips.map(([value, label]) => Object.assign(element('option'), { value, textContent: label })));
    this.clip.value = clip;
    this.clip.disabled = clips.length === 0;
  }

  showClip(time: number, duration: number, playing: boolean): void {
    this.play.textContent = playing ? 'Pause' : 'Play';
    this.scrubBar.max = String(Math.max(duration, 0.001));
    if (document.activeElement !== this.scrubBar) this.scrubBar.value = String(time);
    this.time.textContent = `${time.toFixed(2)} s`;
  }

  showSettings(speed: number, light: BenchLight, dressed: boolean, toggles: Readonly<Record<string, number>>): void {
    this.speed.value = String(speed);
    this.light.value = light;
    this.dressed.checked = dressed;
    for (const [id, input] of this.toggles) {
      if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = toggles[id] === 1;
      else input.value = String(toggles[id]);
    }
  }

  showReadout(text: string): void {
    this.readout.textContent = text;
  }

  /** A line over the view for a few seconds, such as a model reloaded. */
  flash(text: string): void {
    this.note.textContent = text;
    this.note.classList.add('shown');
    clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.note.classList.remove('shown'), 3000);
  }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  return made;
}

function button(text: string, pressed: () => void): HTMLButtonElement {
  const made = element('button', '', text);
  made.addEventListener('click', pressed);
  return made;
}

function select(options: ReadonlyArray<[string, string]>, picked: (value: string) => void): HTMLSelectElement {
  const made = element('select');
  for (const [value, label] of options) made.append(Object.assign(element('option'), { value, textContent: label }));
  made.addEventListener('change', () => picked(made.value));
  return made;
}

function checkbox(changed: (on: boolean) => void): HTMLInputElement {
  const made = Object.assign(element('input'), { type: 'checkbox' });
  made.addEventListener('change', () => changed(made.checked));
  return made;
}

function labelled(input: HTMLInputElement, text: string): HTMLLabelElement {
  const made = element('label', 'check');
  made.append(input, text);
  return made;
}
