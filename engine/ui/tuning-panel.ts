/**
 * A number that can be tuned live: its label, the slider's range and step, how to read and change it, the group the
 * panel shows it under, if any, and how its value is shown, by default to as many decimals as its step has.
 */
export interface Tunable {
  label: string;
  group?: string;
  min: number;
  max: number;
  step: number;
  get(): number;
  set(value: number): void;
  format?(value: number): string;
}

/**
 * A button on the panel that runs `run`, shown pressed while `pressed` says so, under its group's heading, if any. Its
 * label is read afresh whenever the panel shows itself, so a getter can show what the button is set to.
 */
export interface TuningAction {
  label: string;
  group?: string;
  run(): void;
  pressed?(): boolean;
}

/**
 * What the panel holds besides its tunables: its class name, which places it on screen; rows of actions above the
 * tunables, a row for each run of a group under its heading; more tunables folded away under a toggle labelled
 * `details.label`, starting closed; actions at its foot, beside Copy; and what Copy copies, by default every tunable's
 * value as JSON (`tuningJson`).
 */
export interface TuningPanelOptions {
  className: string;
  actions?: readonly TuningAction[];
  details?: { label: string; tunables: readonly Tunable[] };
  footer?: readonly TuningAction[];
  copy?(): string;
}

/** A tunable for the number `object[key]`, changed in place. */
export function tunable<K extends string>(
  label: string,
  object: Record<K, number>,
  key: K,
  range: { min: number; max: number; step: number },
): Tunable {
  return { label, ...range, get: () => object[key], set: (value) => (object[key] = value) };
}

/** The same tunables, each shown under `group`. */
export function inGroup(group: string, tunables: readonly Tunable[]): Tunable[] {
  return tunables.map((t) => ({ ...t, group }));
}

/** Items in runs of the same group, in order. */
function runsOf<T extends { group?: string }>(items: readonly T[]): Array<{ group: string | undefined; items: T[] }> {
  const runs: Array<{ group: string | undefined; items: T[] }> = [];
  for (const item of items) {
    const last = runs[runs.length - 1];
    if (last && last.group === item.group) last.items.push(item);
    else runs.push({ group: item.group, items: [item] });
  }
  return runs;
}

/** Tunables in runs of the same group, in order, as the panel shows them under each group's heading. */
export function groupRuns(tunables: readonly Tunable[]): Array<{ group: string | undefined; tunables: Tunable[] }> {
  return runsOf(tunables).map(({ group, items }) => ({ group, tunables: items }));
}

/** Actions in runs of the same group, in order, as the panel shows them, each run a row under its group's heading. */
export function actionRuns(actions: readonly TuningAction[]): Array<{ group: string | undefined; actions: TuningAction[] }> {
  return runsOf(actions).map(({ group, items }) => ({ group, actions: items }));
}

/** Every tunable's value now, by its label, as JSON. */
export function tuningJson(tunables: readonly Tunable[]): string {
  return JSON.stringify(Object.fromEntries(tunables.map((t) => [t.label, t.get()])), null, 2);
}

/** How many decimals a value with this step shows. */
const decimalsOf = (step: number): number => Math.max(0, Math.ceil(-Math.log10(step)));

/** A tunable's value as the panel shows it. */
export const shownValue = (t: Tunable): string => (t.format ? t.format(t.get()) : t.get().toFixed(decimalsOf(t.step)));

/**
 * A debug panel of sliders that change numbers while the game runs, one per tunable, each showing its value, under
 * its group's heading; changes apply at once. After each change, or an action, every slider and action shows itself
 * afresh, so a tunable that moves others shows them moved. It opens and closes from a small button, starting closed,
 * and can be closed from code; its Copy button copies the values. Keys and presses on it stay in it rather than
 * reaching the game. Where it sits is the game's, by its class name, with `open` added while it's open.
 */
export class TuningPanel {
  private readonly shows: Array<() => void> = [];
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;

  constructor(parent: HTMLElement, title: string, tunables: readonly Tunable[], options: TuningPanelOptions) {
    const root = (this.root = document.createElement('div'));
    root.className = options.className;
    root.style.cssText =
      'z-index:99;overflow:auto;box-sizing:border-box;font:12px/1.4 ui-monospace,monospace;color:#d8f0c8;' +
      'background:rgba(0,0,0,.6);border-radius:4px;';
    for (const type of ['keydown', 'keyup', 'pointerdown'] as const) root.addEventListener(type, (e) => e.stopPropagation());
    const body = (this.body = document.createElement('div'));
    body.style.cssText = 'padding:0 8px 8px;display:none';
    const toggle = foldingButton(title, body);
    toggle.addEventListener('click', () => root.classList.toggle('open', body.style.display !== 'none'));
    root.append(toggle, body);
    for (const run of actionRuns(options.actions ?? [])) {
      if (run.group !== undefined) body.appendChild(heading(run.group));
      body.appendChild(this.actionRow(run.actions));
    }
    this.addSliders(body, tunables);
    const all = [...tunables];
    if (options.details) {
      const details = document.createElement('div');
      details.style.display = 'none';
      body.append(foldingButton(options.details.label, details), details);
      this.addSliders(details, options.details.tunables);
      all.push(...options.details.tunables);
    }
    const foot = this.actionRow(options.footer ?? []);
    foot.style.marginTop = '8px';
    const copy = button('Copy');
    copy.addEventListener('click', () => void navigator.clipboard?.writeText(options.copy ? options.copy() : tuningJson(all)));
    foot.appendChild(copy);
    body.appendChild(foot);
    parent.appendChild(root);
  }

  /** Folds the panel away, as its button does. */
  close(): void {
    this.body.style.display = 'none';
    this.root.classList.remove('open');
  }

  private showAll(): void {
    for (const show of this.shows) show();
  }

  private addSliders(into: HTMLElement, tunables: readonly Tunable[]): void {
    for (const run of groupRuns(tunables)) {
      if (run.group !== undefined) into.appendChild(heading(run.group));
      for (const t of run.tunables) {
        const { row, show } = slider(t, () => this.showAll());
        this.shows.push(show);
        into.appendChild(row);
      }
    }
  }

  private actionRow(actions: readonly TuningAction[]): HTMLElement {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin:6px 0';
    for (const action of actions) {
      const b = button(action.label);
      const show = () => {
        b.textContent = action.label;
        const pressed = action.pressed?.() ?? false;
        b.setAttribute('aria-pressed', String(pressed));
        b.style.background = pressed ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.1)';
      };
      b.addEventListener('click', () => {
        action.run();
        this.showAll();
      });
      this.shows.push(show);
      show();
      row.appendChild(b);
    }
    return row;
  }
}

/** A full-width button that shows and hides `content`. */
function foldingButton(text: string, content: HTMLElement): HTMLButtonElement {
  const b = button(text);
  b.style.cssText += 'display:block;width:100%;text-align:left;padding:6px 8px;margin-top:6px';
  b.addEventListener('click', () => (content.style.display = content.style.display === 'none' ? 'block' : 'none'));
  return b;
}

function button(text: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.style.cssText = 'font:inherit;color:inherit;background:rgba(255,255,255,.1);border:0;border-radius:3px;padding:2px 8px;cursor:pointer';
  return b;
}

function heading(text: string): HTMLElement {
  const h = document.createElement('div');
  h.textContent = text;
  h.style.cssText = 'margin:10px 0 2px;font-weight:bold;color:#fff;border-bottom:1px solid rgba(255,255,255,.2)';
  return h;
}

/** A slider row for `t`, calling `changed` after each move, and how to show its value afresh. */
function slider(t: Tunable, changed: () => void): { row: HTMLElement; show: () => void } {
  const row = document.createElement('label');
  row.style.cssText = 'display:block;margin:4px 0';
  const name = document.createElement('span');
  name.textContent = t.label;
  const value = document.createElement('b');
  value.style.cssText = 'float:right;margin-left:12px';
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(t.min);
  input.max = String(t.max);
  input.step = String(t.step);
  input.style.cssText = 'display:block;width:100%;margin:2px 0';
  const show = () => {
    input.value = String(t.get());
    value.textContent = shownValue(t);
  };
  show();
  input.addEventListener('input', () => {
    t.set(Number(input.value));
    changed();
  });
  row.append(name, value, input);
  return { row, show };
}
