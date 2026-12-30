import type { Vec2 } from '../../../engine/core/math';
import type { Stage } from '../../../engine/game/game';
import { GamepadReader, PAD_BUTTON, type PadButton } from '../../../engine/input/gamepad';
import { LastInput, likelyInputKind, type InputKind } from '../../../engine/input/last-input';
import { VirtualStick, type StickSettings } from '../../../engine/input/virtual-stick';
import { basicAttackSettings } from '../extensions/basic-attack';
import { dashCommand } from '../extensions/dash';
import type { Command, GameState } from '../rules/state';

/** Phones and tablets play by thumbs, on a stick and buttons; a computer by mouse and keys, or by a pad. */
export type ControlScheme = 'touch' | 'pc' | 'pad';

export const schemeOf = (kind: InputKind): ControlScheme =>
  kind === 'touch' || kind === 'pen' ? 'touch' : kind === 'gamepad' ? 'pad' : 'pc';

/** What the player can do besides walking, each sent as a command. */
const ACTIONS = {
  attack: (): Command => ({ type: 'attackNearest' }),
  dash: dashCommand,
  emp: (): Command => ({ type: 'palmBlast' }),
  link: (): Command => ({ type: 'link' }),
  swap: (): Command => ({ type: 'choosePart', swap: true }),
  keep: (): Command => ({ type: 'choosePart', swap: false }),
  patch: (): Command => ({ type: 'heal' }),
} satisfies Record<string, () => Command>;

/**
 * The pad's buttons for actions, by where they sit, so every pad plays the same, laid out as Diablo IV's: Circle or B
 * dashes (its evade), Triangle or Y casts the EMP, the left bumper patches (its potion), the right trigger Links onto a
 * wreck, and the d-pad's left and right keep or swap a part offered. Cross or A, under the thumb, attacks, held to keep
 * attacking (`PAD_ATTACK`).
 */
export const PAD_ACTIONS: ReadonlyArray<[PadButton, keyof typeof ACTIONS]> = [
  [PAD_BUTTON.right, 'dash'],
  [PAD_BUTTON.top, 'emp'],
  [PAD_BUTTON.leftBumper, 'patch'],
  [PAD_BUTTON.rightArrow, 'swap'],
  [PAD_BUTTON.leftArrow, 'keep'],
  [PAD_BUTTON.rightTrigger, 'link'],
];

export const PAD_ATTACK: PadButton = PAD_BUTTON.bottom;

/** The face buttons, any of which gets U-7 back up once it has fallen. */
const PAD_FACE: readonly PadButton[] = [PAD_BUTTON.bottom, PAD_BUTTON.right, PAD_BUTTON.left, PAD_BUTTON.top];

/** Whether the pad's last read pressed a button that starts play from the title: a face button or Options/Menu. */
export function padStartsPlay(pad: Pick<GamepadReader, 'pressed'>): boolean {
  return pad.pressed(PAD_BUTTON.start) || PAD_FACE.some((b) => pad.pressed(b));
}

/** The commands the pad's buttons pressed at its last read send, in order; once U-7 has fallen, only getting up. */
export function padCommands(pad: Pick<GamepadReader, 'pressed'>, fallen: boolean): Command[] {
  if (fallen) return PAD_FACE.some((b) => pad.pressed(b)) ? [{ type: 'respawn' }] : [];
  const commands: Command[] = [];
  if (pad.pressed(PAD_ATTACK)) commands.push(ACTIONS.attack());
  for (const [button, action] of PAD_ACTIONS) if (pad.pressed(button)) commands.push(ACTIONS[action]());
  return commands;
}

/** The keys for actions, as `KeyboardEvent.key` in lower case. */
export const KEYS: Record<string, keyof typeof ACTIONS> = {
  ' ': 'attack',
  shift: 'dash',
  e: 'emp',
  r: 'link',
  f: 'swap',
  g: 'keep',
  q: 'patch',
};

/**
 * The keys that walk U-7, as `KeyboardEvent.code`, so they sit in the same place on any keyboard layout: which way each
 * pushes on screen, y down.
 */
export const MOVE_KEYS: Record<string, Vec2> = {
  KeyW: { x: 0, y: -1 },
  KeyA: { x: -1, y: 0 },
  KeyS: { x: 0, y: 1 },
  KeyD: { x: 1, y: 0 },
};

/** The push on screen of the movement keys held, of length 1, or (0, 0) for none or keys that cancel out. Writes into `out`. */
export function keysPush(held: ReadonlySet<string>, out: Vec2): Vec2 {
  let x = 0;
  let y = 0;
  for (const code of held) {
    const push = MOVE_KEYS[code];
    if (!push) continue;
    x += push.x;
    y += push.y;
  }
  const length = Math.hypot(x, y);
  out.x = length === 0 ? 0 : x / length;
  out.y = length === 0 ? 0 : y / length;
  return out;
}

/**
 * A key as `KEYS` names it, from a keyboard event. Space is read by where it sits (`code`) as well as by what it types,
 * since some keyboards, such as an iPad's keyboard dock, report it under another name or none.
 */
export function keyOf(e: { key: string; code: string }): string {
  return e.code === 'Space' || e.key === 'Spacebar' ? ' ' : e.key;
}

/** The command a key sends, or null for a key that does nothing. */
export function keyCommand(key: string): Command | null {
  const action = KEYS[key.toLowerCase()];
  return action ? ACTIONS[action]() : null;
}

/**
 * Whether holding the attack button should press attack again this step: with its fists, every step U-7 is free,
 * which swings again as soon as it can and stands it still until then; otherwise once U-7 has no machine to fight and could swing, so it turns
 * to the next machine, or swings at the air while none is near.
 */
export function attackAgain(state: GameState): boolean {
  const { hero } = state;
  if (hero.dead || hero.move !== null) return false;
  return basicAttackSettings(state) !== null || (hero.targetId === null && hero.swing < 0 && hero.attackCooldown <= 0);
}

/**
 * The stick's feel, measured on the screen's shorter side so it suits a thumb on a phone and on a tablet. It stays put
 * in the bottom left corner, where `theme.css` draws it (mirroring Attack in the bottom right), and is pushed all the
 * way by a thumb's short slide from its middle; a press anywhere round it, out to `STICK_AREA` times its radius, takes it.
 */
export const STICK: StickSettings = {
  get radius() {
    return Math.min(72, Math.max(36, Math.min(innerWidth, innerHeight) * 0.095));
  },
  deadZone: 0.15,
  tapSlop: 10,
  pointerTypes: ['touch', 'pen'],
  area: (x, y) => {
    const { x: cx, y: cy } = stickMiddle();
    return Math.hypot(x - cx, y - cy) <= STICK.radius * STICK_AREA;
  },
  origin: () => stickMiddle(),
};

/** How far round the stick a press takes it, as a share of its radius. */
const STICK_AREA = 2.2;

/** The middle of the stick as drawn. */
function stickMiddle(): { x: number; y: number } {
  const r = document.getElementById('stick')!.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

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
 * computer, `MOVE_KEYS` walk it, `KEYS` act, and holding Space keeps attacking like the button; on a pad, its left
 * stick walks it, `PAD_ACTIONS` act and holding `PAD_ATTACK` keeps attacking. Whichever is used, the HUD's buttons work.
 */
export class Controls {
  readonly stick = new VirtualStick(STICK, {
    base: document.getElementById('stick')!,
    knob: document.querySelector<HTMLElement>('#stick i')!,
  });
  private readonly lastInput = new LastInput(window, likelyInputKind());
  readonly pad = new GamepadReader(() => navigator.getGamepads?.() ?? []);
  /** Whether the attack button or Space is held down. */
  attackHeld = false;
  /** The movement keys held down, by `KeyboardEvent.code`. */
  private readonly moveKeys = new Set<string>();
  /** Where the mouse is on screen, or null before it has moved. */
  private mouse: Vec2 | null = null;

  constructor(private readonly stage: Stage<Command>) {
    stage.claimPresses(this.stick);
    addEventListener('keydown', (e) => {
      // Leaves the browser's own shortcuts, such as reloading, alone.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (MOVE_KEYS[e.code]) {
        e.preventDefault();
        this.moveKeys.add(e.code);
        return;
      }
      const key = keyOf(e);
      if (!KEYS[key.toLowerCase()]) return;
      e.preventDefault();
      // A held key repeats; holding Space keeps attacking through `attackHeld` instead.
      if (e.repeat) return;
      if (key === ' ') this.attackHeld = true;
      const command = keyCommand(key);
      if (command?.type === 'palmBlast') {
        // Its key casts at the ground under the mouse, as a skill's key does in Diablo.
        const at = this.mouse ? stage.renderer.pick(this.mouse.x, this.mouse.y)?.ground : null;
        if (at) command.at = { x: at.x, y: at.y };
      }
      if (command) stage.send(command);
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.mouse ??= { x: 0, y: 0 };
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    addEventListener('keyup', (e) => {
      this.moveKeys.delete(e.code);
      if (keyOf(e) === ' ') this.attackHeld = false;
    });
    // Keys let go of while the page is in the background never send their keyup.
    addEventListener('blur', () => {
      this.moveKeys.clear();
      this.attackHeld = false;
    });
  }

  /**
   * Whether the attack button, Space or the pad's attack is held down, which keeps attacking, and stands U-7 still to
   * fight; with its fists, steering then only aims its swings.
   */
  get attacking(): boolean {
    return this.attackHeld || this.pad.down(PAD_ATTACK);
  }

  /** Reads the pad, once a frame, sending the commands of its buttons just pressed; `fallen` while U-7 is down. */
  readPad(fallen: boolean): void {
    if (this.pad.read()) this.lastInput.use('gamepad');
    for (const command of padCommands(this.pad, fallen)) this.stage.send(command);
  }

  /** The push on screen of the pad's left stick, or null while it rests. */
  padPushOf(out: Vec2): Vec2 | null {
    this.pad.leftStick(out);
    return out.x === 0 && out.y === 0 ? null : out;
  }

  /** The push on screen of the movement keys held (see `keysPush`), or null while they push no way. */
  keysPushOf(out: Vec2): Vec2 | null {
    keysPush(this.moveKeys, out);
    return out.x === 0 && out.y === 0 ? null : out;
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
