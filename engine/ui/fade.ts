/** A full-screen overlay of `colour`, a CSS colour, that fades in and out, for moving between levels. */
export class ScreenFade {
  private readonly element: HTMLElement;

  constructor(parent: HTMLElement, seconds: number, colour: string) {
    this.element = document.createElement('div');
    this.element.style.cssText =
      `position:fixed;inset:0;background:${colour};opacity:0;pointer-events:none;z-index:50;transition:opacity ${seconds}s`;
    parent.appendChild(this.element);
  }

  /** Covers the screen in the colour. */
  fadeOut(): void {
    this.element.style.opacity = '1';
  }

  /** Uncovers the screen again. */
  fadeIn(): void {
    this.element.style.opacity = '0';
  }
}
