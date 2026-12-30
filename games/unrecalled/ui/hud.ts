import type { Vec2 } from '../../../engine/core/math';
import { currentLevel, type Command, type GameState } from '../rules/state';
import { Banner } from './banner';
import { machineSilhouette } from './machine-silhouettes';
import { onHudPress } from '../../../engine/ui/hud-button';
import { ShownValues } from '../../../engine/ui/shown-values';
import { canDash, dashCommand, dashReady, DASH_MOVE } from '../extensions/dash';
import { canPalmBlast, castingPalmBlast, PALM_BLAST, palmBlastCost } from '../extensions/palm-blast';
import { offeredPart, SLOTS, wornIn, type Slot } from '../extensions/parts';
import { platingLeft } from '../extensions/plating';
import { affords, energyOf, energySettings, energyShare, overheated } from '../extensions/energy';
import { heatCss, type HeatColours } from '../extensions/heat-colour';
import { moveTimeLeft } from '../extensions/move-time';
import { allySlots, linkableWreck } from '../extensions/allies';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** Where a point `height` tiles above the ground at (`x`, `y`) is on screen. Writes into `out`. */
type Project = (x: number, y: number, height: number, out: Vec2) => Vec2;

/** Each slot's icon on the page, by its element's id. */
const SLOT_ICONS: Record<Slot, string> = {
  back: 'slotBack', rightArm: 'slotArm', chest: 'slotChest', core: 'slotCore',
};

/** The arc's buttons round Attack on touch, in order. */
const ARC = ['bPatch', 'bDash', 'bEmp'];
/** How far above a wreck its Link tag floats, in tiles. */
const LINK_TAG_HEIGHT = 0.9;
/** How many Link slots the panel always shows, those U-7 hasn't yet with a padlock. */
const LINK_CELLS = 3;
const PADLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
/** Below this share of its most, U-7's integrity turns amber and pulses. */
const LOW_INTEGRITY = 0.3;
/** The lengths round the integrity ring and the plating arc inside it, in the gauge's own units (`index.html`). */
const INTEGRITY_RING = 2 * Math.PI * 64;
const PLATING_RING = 2 * Math.PI * 49;
/** The shortest a spend drains over, in seconds, for one with no move to follow, such as a dash. */
const MIN_DRAIN_SECONDS = 0.15;

/**
 * Unrecalled's HUD: one holographic panel for all of U-7's state, sound at the top right, the buttons and a banner.
 * The panel holds integrity (its health) as a ring of ticks with the number inside and an arc of what's left of its
 * plating within it while it wears some, amber and pulsing once integrity is low; its name, level and scrap; energy as
 * blocks in its core's colours (`heat`), from the core's blue while full through amber to red as it drains, pulsing
 * while U-7 is overheated with a mark where it unlocks again; EXP; a warning line while integrity is critical or U-7
 * is overheated; a cell for each slot U-7 wears gear in, dim while empty, and three Link slots, lit while an ally
 * stands in one and with a padlock on those U-7 hasn't yet. The buttons: attack, the dash once U-7 wears its thrusters,
 * the EMP once it wears the palm blast (with a bar along its foot of how much of its cost the core holds, and HOT on it while overheated), Swap and Keep
 * while a part on the floor is offered for a slot that holds another, Link as a tag over the wreck in reach that can be Linked onto,
 * and patch kits. Attack and patch kits show all the time, the dash and the EMP once their gear is worn, all dim
 * while they can't be used; Link, Swap and Keep show only while they can. The dash and the EMP shake when pressed without the energy for them. Where it
 * all sits by the input used last and the screen's shape is `theme.css`'s, by `body[data-controls]`.
 */
export class Hud {
  private readonly shown = new ShownValues();
  /** The energy bar draining from `from` to `to`, from `start` to `end` in game seconds. */
  private readonly drain = { from: 1, to: 1, start: 0, end: 0 };
  private readonly bannerBox = new Banner({ root: $('banner'), title: $('bannerT'), subtitle: $('bannerS') });
  private readonly linkAt: Vec2 = { x: 0, y: 0 };

  /**
   * `holdAttack` hears the attack button pressed and let go: holding it keeps attacking. `platingHolds` is what plating
   * holds when whole, for its bar, `heat` the colours of the energy bar as it drains, and `project` where a point in the
   * world is on screen, for the Link tag over a wreck.
   */
  constructor(
    send: (command: Command) => void,
    holdAttack: (held: boolean) => void,
    private readonly platingHolds: number,
    private readonly heat: HeatColours,
    private readonly project: Project,
  ) {
    holdButton($('bAttack'), holdAttack);
    onHudPress($('bDash'), () => send(dashCommand()));
    onHudPress($('bLink'), () => send({ type: 'link' }));
    onHudPress($('bSwap'), () => send({ type: 'choosePart', swap: true }));
    onHudPress($('bKeep'), () => send({ type: 'choosePart', swap: false }));
    onHudPress($('bPatch'), () => send({ type: 'heal' }));
  }

  update(state: GameState): void {
    const { hero } = state;
    const { shown } = this;
    shown.set('hp', `${Math.ceil(hero.hp)}/${hero.maxHp}`, () => {
      $('hpTxt').textContent = String(Math.ceil(hero.hp));
      $('hpArc').setAttribute('stroke-dasharray', arc(hero.hp / hero.maxHp, INTEGRITY_RING));
    });
    const low = !hero.dead && hero.hp / hero.maxHp < LOW_INTEGRITY;
    shown.set('hpLow', low, (v) => $('hpBar').classList.toggle('low', v));
    this.showEnergy(state);
    shown.set('plating', platingLeft(state), (v) => {
      $('hpBar').classList.toggle('plated', v > 0);
      $('platingArc').setAttribute('stroke-dasharray', arc(v / this.platingHolds, PLATING_RING));
    });
    shown.set('warn', `${low ? 'INTEGRITY CRITICAL' : ''}${low && overheated(state) ? ' · ' : ''}${overheated(state) ? 'OVERHEATED' : ''}`, (v) => {
      $('warn').textContent = v;
    });
    shown.set('xp', Math.round((hero.xp / hero.xpNext) * 100), (v) => ($('xpFill').style.width = `${v}%`));
    shown.set('scrap', hero.gold, (v) => ($('scrap').textContent = `${v} SCRAP`));
    shown.set('level', hero.level, (v) => ($('lvl').textContent = `LVL ${v}`));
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
    this.showLink(state);
    this.showAllySlots(state);
    this.placeArc(state);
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

  /**
   * A cell beside the gear cells for each Link slot, at least `LINK_CELLS` of them: lit with the silhouette of the
   * machine standing in it as U-7's ally, open
   * while it's free, and with a padlock while U-7 hasn't the slot yet; none at all without slots to have.
   */
  private showAllySlots(state: GameState): void {
    const slots = allySlots(state);
    const kinds = currentLevel(state).allies.filter((a) => !a.dead).slice(0, slots).map((a) => a.kind);
    this.shown.set('allySlots', `${slots}:${kinds.join()}`, () => {
      const cells = $('allySlots');
      cells.hidden = slots === 0;
      $('linkTag').hidden = slots === 0;
      const cell = (k: number): string => {
        if (k < kinds.length) return `<i class="on">${machineSilhouette(kinds[k]!)}</i>`;
        return k < slots ? '<i></i>' : `<i class="locked">${PADLOCK}</i>`;
      };
      cells.innerHTML = Array.from({ length: Math.max(LINK_CELLS, slots) }, (_, k) => cell(k)).join('');
      cells.setAttribute('aria-label', `Link slots: ${kinds.length} of ${slots} in use${kinds.length ? `: ${kinds.join(', ')}` : ''}`);
    });
  }

  /** The Link tag, floating over the wreck U-7 can Link onto while there is one, to tap or click. */
  private showLink(state: GameState): void {
    const wreck = linkableWreck(state);
    this.shown.set('link', wreck !== null, (v) => ($('bLink').hidden = !v));
    if (!wreck) return;
    const at = this.project(wreck.x, wreck.y, LINK_TAG_HEIGHT, this.linkAt);
    this.shown.set('linkAt', `${Math.round(at.x)},${Math.round(at.y)}`, () => {
      $('bLink').style.left = `${Math.round(at.x)}px`;
      $('bLink').style.top = `${Math.round(at.y)}px`;
    });
  }

  /**
   * Numbers the arc's buttons shown, in their order, for `theme.css` to place them along it one after another: patch
   * kits first, then each power as the gear that gives it is put on.
   */
  private placeArc(state: GameState): void {
    const shown = ARC.filter((id) => id !== 'bDash' || canDash(state)).filter((id) => id !== 'bEmp' || canPalmBlast(state));
    this.shown.set('arc', shown.join(), () => shown.forEach((id, k) => $(id).style.setProperty('--slot', String(k))));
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

/** A stroke dash pattern that draws `share` of a ring `length` long, from its start. */
function arc(share: number, length: number): string {
  const drawn = Math.max(0, Math.min(1, share)) * length;
  return `${drawn.toFixed(1)} ${length.toFixed(1)}`;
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
