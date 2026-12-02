import { currentLevel, type Command, type GameState, type SimEvent } from '../rules/state';
import { stopWeaponAttack } from '../rules/weapon-attacks';
import { partOf, SALVAGE_SIGNALS } from './salvage';
import { unrecalled } from './unrecalled-state';

/** U-7's body slots, where it wears the parts it takes from wrecks. Its left arm is always its own hand, for Link. */
export type Slot = 'arm' | 'shoulders' | 'back' | 'chest';

export const SLOTS: readonly Slot[] = ['arm', 'shoulders', 'back', 'chest'];

/**
 * A part U-7 can wear: the slot it goes in, and what wearing it gives, if anything: a weapon in hand, by its id in the
 * hero's `weapons`; a skill, by its id in the hero's `skills`; or a hero move, by its name.
 */
export interface Part {
  slot: Slot;
  weapon?: string;
  skill?: string;
  move?: string;
}

/** What U-7 wears, by slot, and the part offered for a slot that's already full, waiting for the player to keep or swap. */
export interface Slots {
  worn: Partial<Record<Slot, string>>;
  offered: string | null;
}

/** The signals sent as a part goes on, as one is offered for a full slot, and as an offered one is left behind. */
export const SLOT_SIGNALS = { worn: 'partWorn', offered: 'partOffered', left: 'partLeft' } as const;

/** U-7's slots, if it wears parts here: only in the practice arena. */
export const slotsOf = (state: GameState): Slots | undefined => unrecalled(state).slots;

/** Whether U-7 swaps between the weapons it carries: not where it wears parts, since there its arm's part is its weapon. */
export const swapsWeapons = (state: GameState): boolean => slotsOf(state) === undefined;

/** The command that keeps what's worn (`swap` false) or swaps the offered part in. */
export const choosePart = (swap: boolean): Command => ({ type: 'choosePart', swap });

/** U-7 wears parts from now on, starting with nothing: bare hands, and none of what parts give. */
export function wearNothing(state: GameState): void {
  unrecalled(state).slots = { worn: {}, offered: null };
  state.hero.weapon = null;
  state.hero.weapons = [];
}

/** Puts the part `id` on in its slot, in place of whatever was there; an arm part's weapon goes in U-7's hand. */
export function wear(state: GameState, parts: Record<string, Part>, id: string, events: SimEvent[]): void {
  const slots = slotsOf(state);
  const part = parts[id];
  if (!slots || !part) return;
  slots.worn[part.slot] = id;
  const { hero } = state;
  const weapon = SLOTS.map((slot) => parts[slots.worn[slot] ?? '']?.weapon).find((w) => w !== undefined) ?? null;
  if (weapon !== hero.weapon) stopWeaponAttack(state, events);
  hero.weapon = weapon;
  hero.weapons = weapon === null ? [] : [weapon];
  events.push({ type: 'Signal', name: SLOT_SIGNALS.worn, x: hero.x, y: hero.y });
}

/**
 * Whether U-7 can use a skill or move, `what`: always where it doesn't wear parts, and otherwise only while it wears a
 * part that gives it. Every skill comes from a part there, but a move no part gives is U-7's own, such as Link.
 */
export function hasFromParts(state: GameState, parts: Record<string, Part>, what: { skill: string } | { move: string }): boolean {
  const slots = slotsOf(state);
  if (!slots) return true;
  const gives = (part: Part | undefined) =>
    part !== undefined && ('skill' in what ? part.skill === what.skill : part.move === what.move);
  if ('move' in what && !Object.values(parts).some(gives)) return true;
  return SLOTS.some((slot) => gives(parts[slots.worn[slot] ?? '']));
}

/**
 * Before a command reaches U-7: whether it's dealt with here instead. A choice on the keep-or-swap card is; any other
 * command leaves the offered part behind, keeping what's worn, and one for a skill or move U-7 has no part for is
 * dropped (a weapon's own skill, such as the blaster's bolt, it still fires), as is a swap of weapons. Where U-7
 * doesn't wear parts, only a choice is, and it does nothing.
 */
export function slotsCommand(state: GameState, parts: Record<string, Part>, command: Command, events: SimEvent[]): boolean {
  const slots = slotsOf(state);
  if (!slots) return command.type === 'choosePart';
  const offered = slots.offered;
  slots.offered = null;
  if (command.type === 'choosePart') {
    if (offered !== null && command.swap) wear(state, parts, offered, events);
    else if (offered !== null) leave(state, events);
    return true;
  }
  if (offered !== null) leave(state, events);
  if (command.type === 'swapWeapon') return true;
  if (command.type === 'useSkill') {
    const skill = state.rules.hero.skills[command.slot];
    return skill !== undefined && !hasFromParts(state, parts, { skill: skill.id });
  }
  return command.type === 'move' && !hasFromParts(state, parts, { move: command.name });
}

/**
 * Once U-7's commands and moves have run: each part just taken from a wreck (in `events`) goes straight on if its slot
 * is empty or holds the same part, and is otherwise offered for the player to keep what's worn or swap it in. See
 * EXTENSIONS.md.
 */
export function takeParts(state: GameState, parts: Record<string, Part>, events: SimEvent[]): void {
  const slots = slotsOf(state);
  if (!slots) return;
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.type !== 'Signal' || e.name !== SALVAGE_SIGNALS.taken) continue;
    const wreck = currentLevel(state).enemies.find((w) => w.id === e.enemyId);
    const id = wreck && partOf(state, wreck);
    const part = id === undefined ? undefined : parts[id];
    if (!part || !id) continue;
    const worn = slots.worn[part.slot];
    if (worn === undefined || worn === id) wear(state, parts, id, events);
    else {
      slots.offered = id;
      events.push({ type: 'Signal', name: SLOT_SIGNALS.offered, x: state.hero.x, y: state.hero.y });
    }
  }
}

function leave(state: GameState, events: SimEvent[]): void {
  events.push({ type: 'Signal', name: SLOT_SIGNALS.left, x: state.hero.x, y: state.hero.y });
}
