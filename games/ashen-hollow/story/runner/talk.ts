import type { GameState } from '../../rules/state';
import { holds, type When } from '../../rules/story-steps';

/** A button under what someone says. */
export interface Option {
  label: string;
  /** One of the person's services, by its index in their `NpcType`, bought when it's chosen. */
  service?: number;
  /** Shown beside the label, such as a price; `{price}` is replaced by the service's price. */
  tag?: string;
}

/**
 * One thing someone says, while its condition holds. `services` adds the person's services as buttons. `Step` narrows
 * the step names to the game's own, so a misspelt one is a type error.
 */
export type Said<Step extends string = string> = When<Step> & { text: string; services?: boolean };

/** Someone to talk to: their name over the box, and what they say, the first entry whose condition holds. */
export interface Person<Step extends string = string> {
  title: string;
  says: Said<Step>[];
  /** Buttons for their services, added where an entry asks for them. */
  services?: Option[];
  /** The button that closes the box; "Leave" if not given. */
  leave?: string;
}

/** A conversation, ready to show: what's said, with the buttons on offer, the last of which closes it. */
export interface Talk {
  title: string;
  text: string;
  options: Option[];
}

const LEAVE = 'Leave';

/** What `person` says now, or with the quest at `quest`; null if nothing they say applies. */
export function talkTo(person: Person, state: GameState, quest = state.quest): Talk | null {
  const said = person.says.find((s) => holds(state, s, quest));
  if (!said) return null;
  const services = said.services ? person.services ?? [] : [];
  return { title: person.title, text: said.text, options: [...services, { label: person.leave ?? LEAVE }] };
}

/** Fills `{price}` in an option's tag. */
export const priceTag = (tag: string, price: number): string => tag.replaceAll('{price}', String(price));
