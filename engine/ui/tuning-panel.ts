/**
 * A number that can be tuned live: its label, the slider's range and step, how to read and change it, and the group
 * the panel shows it under, if any.
 */
export interface Tunable {
  label: string;
  group?: string;
  min: number;
  max: number;
  step: number;
  get(): number;
  set(value: number): void;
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

/** Tunables in runs of the same group, in order, as the panel shows them under each group's heading. */
export function groupRuns(tunables: readonly Tunable[]): Array<{ group: string | undefined; tunables: Tunable[] }> {
  const runs: Array<{ group: string | undefined; tunables: Tunable[] }> = [];
  for (const t of tunables) {
    const last = runs[runs.length - 1];
    if (last && last.group === t.group) last.tunables.push(t);
    else runs.push({ group: t.group, tunables: [t] });
  }
  return runs;
}

/** Every tunable's value now, by its label, as JSON. */
export function tuningJson(tunables: readonly Tunable[]): string {
  return JSON.stringify(Object.fromEntries(tunables.map((t) => [t.label, t.get()])), null, 2);
}

/** How many decimals a value with this step shows. */
const decimalsOf = (step: number): number => Math.max(0, Math.ceil(-Math.log10(step)));

/**
 * A debug panel of sliders that change numbers while the game runs, one per tunable, each showing its value, under
 * its group's heading; changes apply at once. It opens and closes from a small button, starting closed, and its Copy button copies every value as
 * JSON (`tuningJson`). Keys pressed while it has focus stay in it rather than reaching the game.
 */
export class TuningPanel {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement, title: string, private readonly tunables: readonly Tunable[]) {
    this.root = document.createElement('div');
    this.root.style.cssText =
      'position:fixed;right:8px;top:64px;z-index:99;max-height:calc(100vh - 72px);overflow:auto;' +
      'font:12px/1.4 ui-monospace,monospace;color:#d8f0c8;background:rgba(0,0,0,.6);border-radius:4px;';
    for (const type of ['keydown', 'keyup', 'pointerdown'] as const) this.root.addEventListener(type, (e) => e.stopPropagation());
    const body = document.createElement('div');
    body.style.cssText = 'padding:0 8px 8px;display:none';
    const toggle = button(title);
    toggle.style.cssText += 'display:block;width:100%;text-align:left;padding:6px 8px';
    toggle.addEventListener('click', () => (body.style.display = body.style.display === 'none' ? 'block' : 'none'));
    for (const run of groupRuns(tunables)) {
      if (run.group !== undefined) body.appendChild(heading(run.group));
      for (const t of run.tunables) body.appendChild(slider(t));
    }
    const copy = button('Copy');
    copy.addEventListener('click', () => void navigator.clipboard?.writeText(tuningJson(this.tunables)));
    body.appendChild(copy);
    this.root.append(toggle, body);
    parent.appendChild(this.root);
  }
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

function slider(t: Tunable): HTMLElement {
  const row = document.createElement('label');
  row.style.cssText = 'display:block;margin:4px 0';
  const name = document.createElement('span');
  const value = document.createElement('b');
  value.style.cssText = 'float:right;margin-left:12px';
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(t.min);
  input.max = String(t.max);
  input.step = String(t.step);
  input.value = String(t.get());
  input.style.cssText = 'display:block;width:220px';
  const show = () => (value.textContent = t.get().toFixed(decimalsOf(t.step)));
  name.textContent = t.label;
  show();
  input.addEventListener('input', () => {
    t.set(Number(input.value));
    show();
  });
  row.append(name, value, input);
  return row;
}
