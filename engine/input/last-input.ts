/** A kind of input the player can use. */
export type InputKind = 'touch' | 'pen' | 'mouse' | 'keyboard' | 'gamepad';

/** The kind of input a pointer event came from; events that don't say, such as some synthetic ones, count as the mouse. */
export function pointerKind(pointerType: string): InputKind {
  return pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse';
}

/** A first guess before any input, from what the screen's main pointer is: a finger on phones and tablets. */
export function likelyInputKind(): InputKind {
  return matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
}

/**
 * Which kind of input the player used last, so a game can switch its controls and what it shows to match. It listens
 * to presses, pointer movement and keys on `target` before anything else sees them, including presses that never
 * reach the world, such as on buttons. Pads send no events, so whoever reads them tells it with `use`.
 */
export class LastInput {
  private current: InputKind;
  private readonly listeners: Array<(kind: InputKind) => void> = [];

  constructor(target: EventTarget, initial: InputKind) {
    this.current = initial;
    const onPointer = (e: Event): void => this.use(pointerKind((e as PointerEvent).pointerType));
    target.addEventListener('pointerdown', onPointer, { capture: true });
    target.addEventListener('pointermove', onPointer, { capture: true });
    target.addEventListener('keydown', () => this.use('keyboard'), { capture: true });
  }

  get kind(): InputKind {
    return this.current;
  }

  /** Calls `listener` with each new kind of input as the player switches to it. */
  onChange(listener: (kind: InputKind) => void): void {
    this.listeners.push(listener);
  }

  /** Notes that the player used `kind`, for input it can't hear itself, such as a pad. */
  use(kind: InputKind): void {
    if (kind === this.current) return;
    this.current = kind;
    for (const listener of this.listeners) listener(kind);
  }
}
