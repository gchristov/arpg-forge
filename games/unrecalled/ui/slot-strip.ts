import { ShownValues } from '../../../engine/ui/shown-values';
import type { GameState } from '../rules/state';
import { PART_NAMES, SLOT_NAMES } from '../content/parts';
import { SLOTS, slotsOf } from '../extensions/slots';

/** What an empty slot shows. */
const EMPTY = '–';

/**
 * A small label for each of U-7's body slots, naming the part worn there, shown only where it wears parts: in the
 * practice arena. Each label is made in `root` once, as a `span` with the slot's name in a `b` and the part in an `i`.
 */
export class SlotStrip {
  private readonly shown = new ShownValues();
  private readonly parts = new Map<string, HTMLElement>();

  constructor(private readonly root: HTMLElement) {
    for (const slot of SLOTS) {
      const label = document.createElement('span');
      const name = document.createElement('b');
      const part = document.createElement('i');
      name.textContent = SLOT_NAMES[slot];
      part.textContent = EMPTY;
      label.append(name, part);
      root.append(label);
      this.parts.set(slot, part);
    }
  }

  update(state: GameState): void {
    const slots = slotsOf(state);
    this.shown.set('shown', slots !== undefined, (v) => (this.root.hidden = !v));
    if (!slots) return;
    for (const slot of SLOTS) {
      this.shown.set(slot, slots.worn[slot] ?? '', (id) => {
        const part = this.parts.get(slot)!;
        part.textContent = id === '' ? EMPTY : (PART_NAMES[id] ?? id);
        part.parentElement!.classList.toggle('empty', id === '');
      });
    }
  }
}
