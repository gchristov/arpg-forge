import type { Command, GameState } from '../rules/state';
import { Banner } from './banner';
import { onHudPress } from '../../../engine/ui/hud-button';
import { ShownValues } from '../../../engine/ui/shown-values';
import { dashCommand, dashCooldownLeft } from '../extensions/dash';
import { restLeft } from '../extensions/waves';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

const REST_BANNER = 'rest';

/** What the HUD says in the rest between waves, counting down to the next. */
const restBetweenWaves = (seconds: number) => ({ title: 'Rest', subtitle: `Next wave in ${seconds}` });

/**
 * Unrecalled's HUD: scrap, level and sound at the top right, health and XP at the bottom left, the buttons (attack,
 * dash and patch kits), and banners for waves and the rests between them. On touch the buttons ring a big attack
 * button under the right thumb; with a mouse they run along the bottom, each with its key (`theme.css`, by
 * `body[data-controls]`).
 */
export class Hud {
  private readonly shown = new ShownValues();
  private readonly bannerBox = new Banner({ root: $('banner'), title: $('bannerT'), subtitle: $('bannerS') });

  /** `holdAttack` hears the attack button pressed and let go: holding it keeps attacking. */
  constructor(send: (command: Command) => void, holdAttack: (held: boolean) => void) {
    holdButton($('bAttack'), holdAttack);
    onHudPress($('bDash'), () => send(dashCommand()));
    onHudPress($('bPatch'), () => send({ type: 'heal' }));
  }

  update(state: GameState): void {
    const { hero } = state;
    const { shown } = this;
    shown.set('hp', `${Math.ceil(hero.hp)}/${hero.maxHp}`, (v) => {
      $('hpFill').style.transform = `scaleX(${hero.hp / hero.maxHp})`;
      $('hpTxt').textContent = v.replace('/', ' / ');
    });
    shown.set('xp', Math.round((hero.xp / hero.xpNext) * 100), (v) => ($('xpFill').style.width = `${v}%`));
    shown.set('scrap', hero.gold, (v) => ($('scrap').textContent = `${v} scrap`));
    shown.set('level', hero.level, (v) => ($('lvl').textContent = `Level ${v}`));
    shown.set('patches', hero.healingItems, (v) => {
      $('patchN').textContent = String(v);
      $('bPatch').classList.toggle('off', v <= 0);
    });
    shown.set('dashOff', dashCooldownLeft(state) > 0 || hero.move !== null, (v) => $('bDash').classList.toggle('off', v));
    shown.set('fallen', hero.dead, (v) => ($('fallen').hidden = !v));
    // Counts down the rest after a wave is cleared; the next wave's own banner takes over from it. A rest that ends
    // with no wave, such as when U-7 falls or the waves are switched off, takes its banner down, unless another has
    // replaced it.
    const rest = restLeft(state, state.levelId);
    shown.set('rest', rest === null ? 0 : Math.ceil(rest), (v) => {
      if (v <= 0) return this.bannerBox.hideIfShowing(REST_BANNER);
      const { title, subtitle } = restBetweenWaves(v);
      this.bannerBox.show(title, subtitle, Infinity, REST_BANNER);
    });
  }

  /** A title and subtitle across the screen. Shown until replaced when `seconds` is Infinity. */
  banner(title: string, subtitle = '', seconds = 2.4): void {
    this.bannerBox.show(title, subtitle, seconds);
  }

  hideBanner(): void {
    this.bannerBox.hide();
  }
}

/**
 * Tells `hold` when `button` is pressed and when it's let go, even off the button, without the press reaching the world
 * as a tap.
 */
function holdButton(button: HTMLElement, hold: (held: boolean) => void): void {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      button.setPointerCapture(e.pointerId);
    } catch {
      // Capture can fail for synthetic events; letting go on the button still ends the hold.
    }
    hold(true);
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(end, () => hold(false));
}
