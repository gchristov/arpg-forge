import type { Command, GameState } from '../rules/state';
import { Banner } from './banner';
import { onHudPress } from '../../../engine/ui/hud-button';
import { ShownValues } from '../../../engine/ui/shown-values';
import { canDash, dashCommand, dashCooldownLeft } from '../extensions/dash';
import { canPalmBlast, palmBlastCooldownLeft, palmBlastSettings } from '../extensions/palm-blast';
import { offeredPart, SLOTS, wornIn, type Slot } from '../extensions/parts';
import { platingLeft } from '../extensions/plating';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** Each slot's icon on the page, by its element's id. */
const SLOT_ICONS: Record<Slot, string> = {
  back: 'slotBack', rightArm: 'slotArm', chest: 'slotChest', core: 'slotCore',
};

/**
 * Unrecalled's HUD: scrap, level and sound at the top right; health and XP at the bottom left, with an icon over them
 * for each slot U-7 wears a part in, dim while it's empty, and a bar of what's left of its plating on top of its
 * health while it wears some; the buttons (attack, the dash while U-7 wears its thrusters, the EMP while it wears the
 * palm blast, with a bar along its foot and the seconds left on it while it cools down, Swap and Keep while a part on
 * the floor is offered for a slot that holds another, and patch kits); and a banner. On touch the buttons ring a big
 * attack button under the right thumb; with a mouse they run along the bottom, each with its key (`theme.css`, by
 * `body[data-controls]`).
 */
export class Hud {
  private readonly shown = new ShownValues();
  private readonly bannerBox = new Banner({ root: $('banner'), title: $('bannerT'), subtitle: $('bannerS') });

  /**
   * `holdAttack` hears the attack button pressed and let go: holding it keeps attacking. `platingHolds` is what plating
   * holds when whole, for its bar.
   */
  constructor(send: (command: Command) => void, holdAttack: (held: boolean) => void, private readonly platingHolds: number) {
    holdButton($('bAttack'), holdAttack);
    onHudPress($('bDash'), () => send(dashCommand()));
    onHudPress($('bEmp'), () => send({ type: 'palmBlast' }));
    onHudPress($('bSwap'), () => send({ type: 'choosePart', swap: true }));
    onHudPress($('bKeep'), () => send({ type: 'choosePart', swap: false }));
    onHudPress($('bPatch'), () => send({ type: 'heal' }));
  }

  update(state: GameState): void {
    const { hero } = state;
    const { shown } = this;
    shown.set('hp', `${Math.ceil(hero.hp)}/${hero.maxHp}`, (v) => {
      $('hpFill').style.transform = `scaleX(${hero.hp / hero.maxHp})`;
      $('hpTxt').textContent = v.replace('/', ' / ');
    });
    shown.set('plating', platingLeft(state), (v) => {
      $('platingBar').hidden = v <= 0;
      $('platingFill').style.transform = `scaleX(${v / this.platingHolds})`;
    });
    shown.set('xp', Math.round((hero.xp / hero.xpNext) * 100), (v) => ($('xpFill').style.width = `${v}%`));
    shown.set('scrap', hero.gold, (v) => ($('scrap').textContent = `${v} scrap`));
    shown.set('level', hero.level, (v) => ($('lvl').textContent = `Level ${v}`));
    shown.set('patches', hero.healingItems, (v) => {
      $('patchN').textContent = String(v);
      $('bPatch').classList.toggle('off', v <= 0);
    });
    shown.set('dash', canDash(state), (v) => ($('bDash').hidden = !v));
    shown.set('dashOff', dashCooldownLeft(state) > 0 || hero.move !== null, (v) => $('bDash').classList.toggle('off', v));
    this.showEmp(state);
    shown.set('offered', offeredPart(state) !== null, (v) => {
      $('bSwap').hidden = !v;
      $('bKeep').hidden = !v;
    });
    for (const slot of SLOTS) {
      shown.set(SLOT_ICONS[slot], wornIn(state, slot) ?? '', (v) => $(SLOT_ICONS[slot]).classList.toggle('worn', v !== ''));
    }
    shown.set('fallen', hero.dead, (v) => ($('fallen').hidden = !v));
  }

  /** The EMP button while the palm blast is worn, dim while it cools down, with what's left of the cooldown on it. */
  private showEmp(state: GameState): void {
    const { shown } = this;
    const worn = canPalmBlast(state);
    shown.set('emp', worn, (v) => ($('bEmp').hidden = !v));
    if (!worn) return;
    const left = palmBlastCooldownLeft(state);
    const cooldown = palmBlastSettings(state)!.cooldown;
    shown.set('empOff', left > 0, (v) => $('bEmp').classList.toggle('off', v));
    shown.set('empLeft', left > 0 ? Math.ceil(left) : 0, (v) => ($('empLeft').textContent = v > 0 ? String(v) : ''));
    // In steps of a hundredth, so the bar moves smoothly without being touched every frame.
    shown.set('empBar', cooldown > 0 ? Math.round((left / cooldown) * 100) : 0, (v) => {
      $('empBar').style.transform = `scaleX(${v / 100})`;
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
