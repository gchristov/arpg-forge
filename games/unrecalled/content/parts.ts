import type { Part, Slot } from '../extensions/slots';

/** What the parts machines leave in their wrecks are called, by id, when one is taken or worn. */
export const PART_NAMES: Record<string, string> = {
  plating: 'Crawler plating',
  claw: 'Loader claw',
  optics: 'Sentry optics',
  blaster: 'Blaster',
  chainsaw: 'Chainsaw',
  emp: 'EMP pack',
  thrusters: 'Thrusters',
};

/**
 * The parts U-7 can wear, by id, in the practice arena (`extensions/slots.ts`): in its right arm a weapon, on its
 * shoulders the EMP, on its back thrusters to dash with, and on its chest plating, worn only for now.
 */
export const BODY_PARTS: Record<string, Part> = {
  blaster: { slot: 'arm', weapon: 'blaster' },
  chainsaw: { slot: 'arm', weapon: 'chainsaw' },
  emp: { slot: 'shoulders', skill: 'emp' },
  thrusters: { slot: 'back', move: 'dash' },
  plating: { slot: 'chest' },
};

/** What each slot is called on the HUD. */
export const SLOT_NAMES: Record<Slot, string> = { arm: 'Arm', shoulders: 'Shoulders', back: 'Back', chest: 'Chest' };
