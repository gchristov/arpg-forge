import type { HunterLook } from '../extensions/hunter-effects';
import { PLASMA_BLADE } from './combo-look';
import { ALLY_TINT } from './look';

/**
 * A hunter's own look over its model: the plasma blade it wields drawn as U-7's is, out of its right forearm, a little
 * longer for its size, burning brighter and whiter as each blow winds up; its eyes glowing red, cyan once on U-7's side;
 * and its name over it in a warm red.
 */
export const HUNTER_LOOK: HunterLook = {
  blade: {
    elbow: 'LowerArmR', hand: 'PalmIR', from: 0.45, length: 1.1,
    core: PLASMA_BLADE.core, glow: PLASMA_BLADE.glow, white: PLASMA_BLADE.white, brightness: PLASMA_BLADE.brightness,
    light: PLASMA_BLADE.light, snapSeconds: PLASMA_BLADE.snapOut,
    windUp: { brightness: 1.6, white: 0.35, glow: 0.9, light: 1.5 },
  },
  eyes: {
    head: 'Head', top: 'Head_end', up: 0.85, ahead: 0.25, size: 0.2, colour: 0xff2a1a, allyColour: ALLY_TINT,
    light: { radius: 0.9, intensity: 0.45 },
  },
  name: { above: 0.3, colour: '#ff9a80', allyColour: '#8ae8ff', size: 13 },
};
