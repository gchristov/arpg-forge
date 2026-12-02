import type { Vec2 } from '../../../engine/core/math';
import type { Stage } from '../../../engine/game/game';
import { LastInput, likelyInputKind, type InputKind } from '../../../engine/input/last-input';
import { VirtualStick, type StickSettings } from '../../../engine/input/virtual-stick';
import { EMP_SLOT } from '../content/hero';
import { dashCommand } from '../extensions/dash';
import { linkAction, linkActionCommand } from '../extensions/link-target';
import { swapsWeapons } from '../extensions/slots';
import type { Command, GameState } from '../rules/state';

/** Phones and tablets play by thumbs, on a stick and buttons; a computer by mouse and keys. */
export type ControlScheme = 'touch' | 'pc';

export const schemeOf = (kind: InputKind): ControlScheme => (kind === 'touch' || kind === 'pen' ? 'touch' : 'pc');

/** What the player can do besides walking, each sent as a command, or nothing when there's nothing to do. */
const ACTIONS = {
  attack: (): Command => ({ type: 'attackNearest' }),
  link: (state: GameState): Command | null => {
    const action = linkAction(state);
    return action && linkActionCommand(action);
  },
  emp: (): Command => ({ type: 'useSkill', slot: EMP_SLOT }),
  dash: dashCommand,
  patch: (): Command => ({ type: 'heal' }),
  swap: (state: GameState): Command | null => (swapsWeapons(state) ? { type: 'swapWeapon' } : null),
} satisfies Record<string, (state: GameState) => Command | null>;

/** The keys, as `KeyboardEvent.key` in lower case: the part skills go 1, 2, 3 in the HUD's order. */
export const KEYS: Record<string, keyof typeof ACTIONS> = {
  ' ': 'attack',
  e: 'link',
  '1': 'emp',
  '2': 'dash',
  q: 'patch',
  r: 'swap',
};

/** The command a key sends, or null for a key that does nothing or an action with nothing to do. */
export function keyCommand(key: string, state: GameState): Command | null {
  const action = KEYS[key.toLowerCase()];
  return action ? ACTIONS[action](state) : null;
}

/**
 * Whether holding the attack button should start another attack this step: once U-7 has no machine to fight and could
 * swing, so it turns to the next machine, or swings at the air while none is near.
 */
export function attackAgain(state: GameState): boolean {
  const { hero } = state;
  return !hero.dead && hero.targetId === null && hero.swing < 0 && hero.attackCooldown <= 0 && hero.move === null;
}

/**
 * The stick's feel, measured on the screen's shorter side so it suits a thumb on a phone and on a tablet: pushed all the
 * way a thumb's short slide from where it landed, anywhere in the left half of the screen.
 */
export const STICK: StickSettings = {
  get radius() {
    return Math.min(90, Math.max(44, Math.min(innerWidth, innerHeight) * 0.12));
  },
  deadZone: 0.15,
  tapSlop: 10,
  pointerTypes: ['touch', 'pen'],
  area: (x) => x < innerWidth / 2,
};

/**
 * The ground direction for a push of the stick on screen (`stickX` right, `stickY` down), given which way one tile
 * east (`east`) and one tile south (`south`) of the player run on screen; as long as the push.
 */
export function groundDirection(stickX: number, stickY: number, east: Vec2, south: Vec2, out: Vec2): Vec2 {
  const det = east.x * south.y - east.y * south.x;
  const x = det === 0 ? 0 : (stickX * south.y - stickY * south.x) / det;
  const y = det === 0 ? 0 : (east.x * stickY - east.y * stickX) / det;
  const length = Math.hypot(x, y);
  const push = Math.min(1, Math.hypot(stickX, stickY));
  out.x = length === 0 ? 0 : (x / length) * push;
  out.y = length === 0 ? 0 : (y / length) * push;
  return out;
}

/**
 * Unrecalled's controls besides taps on the world, by the scheme of the input used last: on touch, the stick (a press
 * in the left half, `#stick` drawn where it lands) walks U-7 and holding the attack button keeps attacking; on a
 * computer, `KEYS`. Either way the HUD's buttons work.
 */
export class Controls {
  readonly stick = new VirtualStick(STICK, {
    base: document.getElementById('stick')!,
    knob: document.querySelector<HTMLElement>('#stick i')!,
  });
  private readonly lastInput = new LastInput(window, likelyInputKind());
  /**
   * Whether the attack button is held down, which keeps attacking, and stands U-7 still to fight unless its weapon fires
   * on the move.
   */
  attackHeld = false;

  constructor(stage: Stage<Command>, state: GameState) {
    stage.claimPresses(this.stick);
    addEventListener('keydown', (e) => {
      // Leaves the browser's own shortcuts, such as reloading, alone.
      if (e.ctrlKey || e.metaKey || e.altKey || !KEYS[e.key.toLowerCase()]) return;
      e.preventDefault();
      const command = keyCommand(e.key, state);
      if (command) stage.send(command);
    });
  }

  get scheme(): ControlScheme {
    return schemeOf(this.lastInput.kind);
  }

  /** Calls `listener` now with the scheme, and again each time the player switches. */
  onScheme(listener: (scheme: ControlScheme) => void): void {
    listener(this.scheme);
    let shown = this.scheme;
    this.lastInput.onChange((kind) => {
      if (schemeOf(kind) === shown) return;
      shown = schemeOf(kind);
      listener(shown);
    });
  }
}
