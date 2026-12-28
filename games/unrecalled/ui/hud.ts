import type { Command, GameState } from '../rules/state';
import { Banner } from './banner';
import { onHudPress } from '../../../engine/ui/hud-button';
import { ShownValues } from '../../../engine/ui/shown-values';
import { canDash, dashCommand, dashReady, DASH_MOVE } from '../extensions/dash';
import { canPalmBlast, castingPalmBlast, PALM_BLAST, palmBlastCost } from '../extensions/palm-blast';
import { offeredPart, SLOTS, wornIn, type Slot } from '../extensions/parts';
import { platingLeft } from '../extensions/plating';
import { affords, energyOf, energySettings, energyShare, overheated } from '../extensions/energy';
import { heatCss, type HeatColours } from '../extensions/heat-colour';
import { moveTimeLeft } from '../extensions/move-time';
import { alliesStanding, allySlots, overridableWreck } from '../extensions/allies';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** Each slot's icon on the page, by its element's id. */
const SLOT_ICONS: Record<Slot, string> = {
  back: 'slotBack', rightArm: 'slotArm', chest: 'slotChest', core: 'slotCore',
};

/** Below this share of its most, U-7's integrity bar flickers and sparks. */
const LOW_INTEGRITY = 0.3;
/** The shortest a spend drains over, in seconds, for one with no move to follow, such as a dash. */
const MIN_DRAIN_SECONDS = 0.15;

/**
 * Unrecalled's HUD: scrap, level and sound at the top right; U-7's integrity (its health), its energy and XP at the
 * bottom left, with an icon over them for each slot U-7 wears a part in, dim while it's empty, and a bar of what's left
 * of its plating on top of its integrity while it wears some, and a pip beside the icons for each ally slot, lit while
 * an ally stands in it. Integrity is steel-white, flickering and sparking once
 * it's low; energy is in U-7's core colours (`heat`), from the core's blue while full through amber to red as it
 * drains, pulsing red while U-7 is overheated with a mark where it unlocks again; the buttons (attack, the dash while
 * U-7 wears its thrusters, the EMP while it wears the palm blast, with a bar along its foot of how much of its cost the
 * core holds, and HOT on it while U-7 is overheated, Swap and Keep while a part on the floor is offered for a slot that
 * holds another, Override while a wreck in reach can be overridden, and patch kits), the dash and the EMP shaking when pressed without the energy for them; and a banner. On touch the buttons ring a big
 * attack button under the right thumb; with a mouse they run along the bottom, each with its key (`theme.css`, by
 * `body[data-controls]`).
 */
export class Hud {
  private readonly shown = new ShownValues();
  /** The energy bar draining from `from` to `to`, from `start` to `end` in game seconds. */
  private readonly drain = { from: 1, to: 1, start: 0, end: 0 };
  private readonly bannerBox = new Banner({ root: $('banner'), title: $('bannerT'), subtitle: $('bannerS') });

  /**
   * `holdAttack` hears the attack button pressed and let go: holding it keeps attacking. `platingHolds` is what plating
   * holds when whole, for its bar, and `heat` the colours of the energy bar as it drains.
   */
  constructor(
    send: (command: Command) => void,
    holdAttack: (held: boolean) => void,
    private readonly platingHolds: number,
    private readonly heat: HeatColours,
  ) {
    holdButton($('bAttack'), holdAttack);
    onHudPress($('bDash'), () => send(dashCommand()));
    onHudPress($('bEmp'), () => send({ type: 'palmBlast' }));
    onHudPress($('bOverride'), () => send({ type: 'override' }));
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
      $('hpSparks').style.left = `${(hero.hp / hero.maxHp) * 100}%`;
    });
    shown.set('hpLow', !hero.dead && hero.hp / hero.maxHp < LOW_INTEGRITY, (v) => $('hpBar').classList.toggle('low', v));
    this.showEnergy(state);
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
    shown.set('dashOff', !dashReady(state) || hero.move !== null, (v) => $('bDash').classList.toggle('off', v));
    this.showEmp(state);
    shown.set('offered', offeredPart(state) !== null, (v) => {
      $('bSwap').hidden = !v;
      $('bKeep').hidden = !v;
    });
    for (const slot of SLOTS) {
      shown.set(SLOT_ICONS[slot], wornIn(state, slot) ?? '', (v) => $(SLOT_ICONS[slot]).classList.toggle('worn', v !== ''));
    }
    shown.set('override', overridableWreck(state) !== null, (v) => ($('bOverride').hidden = !v));
    this.showAllySlots(state);
    shown.set('fallen', hero.dead, (v) => ($('fallen').hidden = !v));
  }

  /**
   * The energy bar, in steps of a hundredth so it moves smoothly without being touched every frame. What a move spends
   * drains away over the move, so the bar reaches its new level as the move ends, rather than dropping at the press.
   */
  private showEnergy(state: GameState): void {
    const { shown, drain } = this;
    const share = energyShare(state);
    if (share < drain.to - 1e-6) {
      drain.from = this.drainedShare(state.time);
      drain.start = state.time;
      drain.end = state.time + Math.max(MIN_DRAIN_SECONDS, moveTimeLeft(state));
    }
    drain.to = share;
    shown.set('energy', Math.round(this.drainedShare(state.time) * 100), (v) => {
      const fill = $('energyFill');
      fill.style.transform = `scaleX(${v / 100})`;
      fill.style.background = heatCss(this.heat, 1 - v / 100);
    });
    shown.set('overheated', overheated(state), (v) => $('energyBar').classList.toggle('hot', v));
    shown.set('unlockAt', energySettings(state)?.unlockAt ?? 0, (v) => ($('energyUnlock').style.left = `${v * 100}%`));
  }

  /**
   * The EMP button while the palm blast is worn, dim while U-7 can't pay for it or is casting it, HOT while it's
   * overheated, with a bar along its foot filling as the core holds more of its cost.
   */
  private showEmp(state: GameState): void {
    const { shown } = this;
    const worn = canPalmBlast(state);
    shown.set('emp', worn, (v) => ($('bEmp').hidden = !v));
    if (!worn) return;
    const cost = palmBlastCost(state);
    shown.set('empOff', !affords(state, cost) || castingPalmBlast(state), (v) => $('bEmp').classList.toggle('off', v));
    shown.set('empHot', overheated(state), (v) => {
      $('empNote').textContent = v ? 'HOT' : '';
      $('bEmp').classList.toggle('hot', v);
    });
    // In steps of a hundredth, so the bar moves smoothly without being touched every frame.
    const held = cost > 0 ? Math.min(1, energyOf(state).energy / cost) : 1;
    shown.set('empBar', Math.round(held * 100), (v) => ($('empBar').style.transform = `scaleX(${v / 100})`));
  }

  /** A pip beside the part icons for each ally slot U-7 has, lit while an ally stands in it; none without slots. */
  private showAllySlots(state: GameState): void {
    const slots = allySlots(state);
    const standing = Math.min(slots, alliesStanding(state));
    this.shown.set('allySlots', slots * 1000 + standing, () => {
      const pips = $('allySlots');
      pips.hidden = slots === 0;
      pips.innerHTML = Array.from({ length: slots }, (_, k) => (k < standing ? '<i class="on"></i>' : '<i></i>')).join('');
      pips.setAttribute('aria-label', `Allies: ${standing} of ${slots}`);
    });
  }

  /** How full the energy bar shows at `time`: on its way down to what's left while a move spends it, else what's left. */
  private drainedShare(time: number): number {
    const { from, to, start, end } = this.drain;
    if (time >= end || to >= from) return to;
    return from + ((to - from) * (time - start)) / (end - start);
  }

  /** Shakes the button of a power, by its name, pressed without the energy for it. */
  refused(power: string): void {
    const button = power === PALM_BLAST ? $('bEmp') : power === DASH_MOVE ? $('bDash') : null;
    if (!button) return;
    button.classList.remove('denied');
    // Read so the browser sees the class gone before it's back, and plays the shake again.
    void button.offsetWidth;
    button.classList.add('denied');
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
