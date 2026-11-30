import type { Vec2 } from '../core/math';

const TEXT_POOL = 32;
const BAR_POOL = 24;
const TAG_POOL = 8;

/**
 * How floating text moves: it shows for `seconds`, rising `rise` tiles a second. Its opacity starts at `fade.from` and
 * drops by `fade.perSecond` each second, kept within 0 to 1, so a `from` above 1 holds it solid a while before it fades.
 */
export interface FloatingTextLook {
  seconds: number;
  rise: number;
  fade: { from: number; perSecond: number };
}

export const floatingTextOpacity = (look: FloatingTextLook, age: number): number =>
  Math.max(0, Math.min(1, look.fade.from - age * look.fade.perSecond));

/**
 * Positions a label centred on a screen point. A transform only moves the element's layer, where changing `left` and
 * `top` every frame would make the browser lay out the page again.
 */
const place = (p: Vec2): string => `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-50%)`;

export type Project = (x: number, y: number, height: number, out: Vec2) => Vec2;

interface FloatingText {
  element: HTMLElement;
  x: number;
  y: number;
  height: number;
  age: number;
}

/**
 * Text and health bars that follow points in the world: damage numbers, pickups, messages. Pooled DOM elements,
 * positioned each frame by projecting world points onto the screen. The game styles them through their classes,
 * `world-text`, `world-tag` and `world-bar` (with an `i` inside it for the filled part).
 */
export class WorldLabels {
  private readonly texts: FloatingText[] = [];
  private readonly bars: Array<{ element: HTMLElement; fill: HTMLElement }> = [];
  private readonly point: Vec2 = { x: 0, y: 0 };
  private readonly tags: Array<{ element: HTMLElement; text: string; colour: string; size: number }> = [];
  private barsUsed = 0;
  private tagsUsed = 0;

  constructor(parent: HTMLElement, private readonly look: FloatingTextLook) {
    const layer = document.createElement('div');
    layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5';
    parent.appendChild(layer);
    for (let i = 0; i < TEXT_POOL; i++) {
      const element = document.createElement('div');
      element.className = 'world-text';
      element.style.cssText =
        'position:absolute;left:0;top:0;white-space:nowrap;will-change:transform;display:none';
      layer.appendChild(element);
      this.texts.push({ element, x: 0, y: 0, height: 0, age: look.seconds });
    }
    for (let i = 0; i < BAR_POOL; i++) {
      const element = document.createElement('div');
      element.className = 'world-bar';
      element.style.cssText = 'position:absolute;left:0;top:0;will-change:transform;display:none';
      const fill = document.createElement('i');
      fill.style.cssText = 'display:block;height:100%';
      element.appendChild(fill);
      layer.appendChild(element);
      this.bars.push({ element, fill });
    }
    for (let i = 0; i < TAG_POOL; i++) {
      const element = document.createElement('div');
      element.className = 'world-tag';
      element.style.cssText =
        'position:absolute;left:0;top:0;white-space:nowrap;will-change:transform;display:none';
      layer.appendChild(element);
      this.tags.push({ element, text: '', colour: '', size: 0 });
    }
  }

  /** Floating text that rises from a point, `height` tiles above the ground. */
  text(x: number, y: number, height: number, text: string, colour: string, sizePx: number): void {
    const t = this.texts.reduce((oldest, candidate) => (candidate.age > oldest.age ? candidate : oldest));
    t.x = x;
    t.y = y;
    t.height = height;
    t.age = 0;
    t.element.textContent = text;
    t.element.style.color = colour;
    t.element.style.fontSize = `${sizePx}px`;
    t.element.style.display = '';
  }

  /** Starts a frame's health bars. Call `bar` for each, then `endBars`. */
  beginBars(): void {
    this.barsUsed = 0;
  }

  bar(project: Project, x: number, y: number, height: number, share: number, widthPx: number): void {
    const bar = this.bars[this.barsUsed++];
    if (!bar) return;
    const p = project(x, y, height, this.point);
    bar.element.style.display = '';
    bar.element.style.width = `${widthPx}px`;
    bar.element.style.transform = place(p);
    bar.fill.style.width = `${Math.max(0, Math.min(1, share)) * 100}%`;
  }

  endBars(): void {
    for (let i = this.barsUsed; i < BAR_POOL; i++) this.bars[i]!.element.style.display = 'none';
  }

  /** Starts a frame's tags, text held over a point such as a name. Call `tag` for each, then `endTags`. */
  beginTags(): void {
    this.tagsUsed = 0;
  }

  tag(project: Project, x: number, y: number, height: number, text: string, colour: string, sizePx: number): void {
    const tag = this.tags[this.tagsUsed++];
    if (!tag) return;
    const { element } = tag;
    // Restyled only on change, so a tag held still doesn't make the browser lay it out again each frame.
    if (tag.text !== text) element.textContent = tag.text = text;
    if (tag.colour !== colour) element.style.color = tag.colour = colour;
    if (tag.size !== sizePx) element.style.fontSize = `${(tag.size = sizePx)}px`;
    element.style.display = '';
    element.style.transform = place(project(x, y, height, this.point));
  }

  endTags(): void {
    for (let i = this.tagsUsed; i < TAG_POOL; i++) this.tags[i]!.element.style.display = 'none';
  }

  update(project: Project, frameSeconds: number): void {
    const { seconds, rise } = this.look;
    for (const t of this.texts) {
      if (t.age >= seconds) continue;
      t.age += frameSeconds;
      if (t.age >= seconds) {
        t.element.style.display = 'none';
        continue;
      }
      const p = project(t.x, t.y, t.height + t.age * rise, this.point);
      t.element.style.transform = place(p);
      t.element.style.opacity = String(floatingTextOpacity(this.look, t.age));
    }
  }
}
