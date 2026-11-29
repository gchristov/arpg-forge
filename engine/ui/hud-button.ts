/** Calls `action` when a HUD button is pressed, without the press also reaching the world as a tap. */
export function onHudPress(button: HTMLElement, action: () => void): void {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    action();
  });
}
