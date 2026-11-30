import { onHudPress } from '../../../engine/ui/hud-button';
import { ShownValues } from '../../../engine/ui/shown-values';
import type { Command, GameState } from '../rules/state';
import { BODY_PARTS, PART_NAMES, SLOT_NAMES } from '../content/parts';
import { choosePart, slotsOf } from '../extensions/slots';

/** The elements the card is made of; the game's page and style sheet decide how it looks. */
export interface PartCardElements {
  root: HTMLElement;
  slot: HTMLElement;
  worn: HTMLElement;
  offered: HTMLElement;
  keep: HTMLElement;
  swap: HTMLElement;
}

/**
 * The keep-or-swap card over the HUD, shown while a part is offered for a slot that's already full: the slot, what's
 * worn in it against what's offered, and a button for each choice. The fight carries on meanwhile, and anything else
 * the player does keeps what's worn (`extensions/slots.ts`).
 */
export class PartCard {
  private readonly shown = new ShownValues();

  constructor(private readonly el: PartCardElements, send: (command: Command) => void) {
    onHudPress(el.keep, () => send(choosePart(false)));
    onHudPress(el.swap, () => send(choosePart(true)));
  }

  update(state: GameState): void {
    const slots = slotsOf(state);
    const offered = slots?.offered ?? null;
    this.shown.set('offered', offered ?? '', (id) => {
      this.el.root.hidden = id === '';
      const slot = BODY_PARTS[id]?.slot;
      if (!slots || !slot) return;
      const worn = slots.worn[slot] ?? '';
      this.el.slot.textContent = SLOT_NAMES[slot];
      this.el.worn.textContent = PART_NAMES[worn] ?? worn;
      this.el.offered.textContent = PART_NAMES[id] ?? id;
    });
  }
}
