import type { Command } from '../../rules/state';
import type { DialogBox } from '../../ui/dialog-box';
import { priceTag, type Talk } from './talk';

/** What showing a conversation needs from the game. */
export interface ConversationParts {
  send(command: Command): void;
  /** What a person's service costs now, by their id and the service's index. */
  price(npcId: number, service: number): number;
  /** What the hero can spend. */
  money(): number;
}

/**
 * Shows a conversation in the dialogue box. A button with a service buys it and leaves the box open; any other closes
 * the box.
 */
export class ConversationView {
  constructor(
    private readonly dialog: DialogBox,
    private readonly parts: ConversationParts,
  ) {}

  show(talk: Talk, npcId: number): void {
    const { dialog, parts } = this;
    dialog.open(
      talk.title,
      talk.text,
      talk.options.map((o) => {
        const price = o.service !== undefined ? parts.price(npcId, o.service) : 0;
        return {
          label: o.label,
          ...(o.tag ? { tag: priceTag(o.tag, price) } : {}),
          disabled: parts.money() < price,
          onChoose: () => {
            if (o.service !== undefined) parts.send({ type: 'useService', npcId, service: o.service });
            else dialog.close();
          },
        };
      }),
      npcId,
    );
  }
}
