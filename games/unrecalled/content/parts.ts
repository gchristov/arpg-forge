import type { PartId, Slot } from '../extensions/parts';

/** What each part is called, on its label on the floor and on the HUD. */
export const PART_NAMES: Record<PartId, string> = {
  thrusters: 'Thrusters',
  plasmaBlade: 'Plasma blade',
  plating: 'Plating',
  empCannon: 'EMP cannon',
};

/** What putting a part on gives U-7, shown under its name as it's worn. */
export const PART_GAINS: Record<PartId, string> = {
  thrusters: 'You can dash',
  plasmaBlade: 'The full combo',
  plating: 'Hits wear it first',
  empCannon: 'Stuns machines where it bursts',
};

/** What's shown as plating worn is made whole again by another. */
export const PLATING_RESTORED = 'Plating restored';

/** What each slot is called on the HUD. */
export const SLOT_NAMES: Record<Slot, string> = {
  back: 'Back', rightArm: 'Right arm', chest: 'Chest', shoulders: 'Shoulders',
};
