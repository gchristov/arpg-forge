import { currentLevel, type Command, type GameState } from '../rules/state';
import { Banner } from './banner';
import { onHudPress } from '../../../engine/ui/hud-button';
import { type FeedOptions, MessageFeed, type Speaker } from './message-feed';
import { ShownValues } from '../../../engine/ui/shown-values';
import { ENEMIES } from '../content/enemies';
import { EMP_SLOT, WEAPON_NAMES } from '../content/hero';
import { DASH_MOVE, dashCommand, type DashSettings } from '../extensions/dash';
import { linkActionCommand, type LinkAction } from '../extensions/link-target';
import { restLeft } from '../extensions/waves';
import { hudButtons } from './hud-buttons';
import { PartCard } from './part-card';
import { SlotStrip } from './slot-strip';
import { QUEST } from '../story/quest';
import { restBetweenWaves } from '../story/lines';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/**
 * Unrecalled's HUD: the objective at the top left, scrap, level and sound at the top right, the story's lines one at a
 * time above the buttons (where dialogue opens too, so the lines wait for it), health, charge and XP at the bottom left,
 * the buttons (attack, named for the weapon in hand, and patch kits always, and the others only while they can be
 * used: `hud-buttons.ts`), the boss bar, and banners for places and for the rest between waves. On touch the buttons
 * ring a big attack button under the right thumb; with a mouse they run along the bottom, each with its key
 * (`theme.css`, by `body[data-controls]`). In the practice arena, where U-7 wears parts, a label shows for each slot,
 * and the keep-or-swap card for a part offered for a full one.
 */
export class Hud {
  private readonly shown = new ShownValues();
  private readonly bannerBox = new Banner({ root: $('banner'), title: $('bannerT'), subtitle: $('bannerS') });
  private readonly feed: MessageFeed;
  private readonly slotStrip = new SlotStrip($('slots'));
  private readonly partCard: PartCard;
  /** Keeps the EMP's button hidden even once U-7 has it, while the scene that gives it plays. */
  empWithheld = false;
  /** Whether the objective shows at the top left: not in the practice arena, where no story runs. */
  objectiveShown = true;
  /** Whether Link has a button, shown while there's a broken machine to finish or a wreck to salvage. */
  linkButtonShown = true;
  /** Whether Link's button pulses only for big machines it can finish, rather than for every one. */
  linkPulsesOnlyForBig = false;
  /** What the Link button does, as of the last update. */
  private link: LinkAction | null = null;

  /** `holdAttack` hears the attack button pressed and let go: holding it keeps attacking. */
  constructor(send: (command: Command) => void, holdAttack: (held: boolean) => void, feed: FeedOptions) {
    this.feed = new MessageFeed($('feed'), feed);
    this.partCard = new PartCard(
      { root: $('partCard'), slot: $('cardSlot'), worn: $('cardWorn'), offered: $('cardOffered'), keep: $('cardKeep'), swap: $('cardSwap') },
      send,
    );
    // The log lists every line and page so far, for one missed or closed too soon.
    $('logOpen').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.showLog();
    });
    // Taps on the list itself scroll it; anywhere else closes the log.
    $('log').addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (!(e.target as HTMLElement).closest('#logLines')) $('log').hidden = true;
    });
    holdButton($('bAttack'), holdAttack);
    $('bLink').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.link) send(linkActionCommand(this.link));
    });
    onHudPress($('bSwap'), () => send({ type: 'swapWeapon' }));
    onHudPress($('bEmp'), () => send({ type: 'useSkill', slot: EMP_SLOT }));
    onHudPress($('bDash'), () => send(dashCommand()));
    onHudPress($('bPatch'), () => send({ type: 'heal' }));
  }

  /** `place` names where U-7 is: its level, or the named part of it. */
  update(state: GameState, place: string): void {
    const { hero } = state;
    const { shown } = this;
    shown.set('hp', `${Math.ceil(hero.hp)}/${hero.maxHp}`, (v) => {
      $('hpFill').style.transform = `scaleX(${hero.hp / hero.maxHp})`;
      $('hpTxt').textContent = v.replace('/', ' / ');
    });
    shown.set('charge', Math.floor(hero.resource), (v) => {
      $('chargeFill').style.transform = `scaleX(${hero.resource / hero.maxResource})`;
      $('chargeTxt').textContent = `${v} charge`;
    });
    shown.set('xp', Math.round((hero.xp / hero.xpNext) * 100), (v) => ($('xpFill').style.width = `${v}%`));
    shown.set('scrap', hero.gold, (v) => ($('scrap').textContent = `${v} scrap`));
    shown.set('level', hero.level, (v) => ($('lvl').textContent = `Level ${v}`));
    shown.set('patches', hero.healingItems, (v) => {
      $('patchN').textContent = String(v);
      $('bPatch').classList.toggle('off', v <= 0);
    });
    const buttons = hudButtons(state, {
      empWithheld: this.empWithheld, linkByButton: this.linkButtonShown, linkPulsesOnlyForBig: this.linkPulsesOnlyForBig,
    });
    this.link = buttons.link;
    shown.set('link', this.link !== null, (v) => ($('bLink').hidden = !v));
    shown.set('linkPulses', buttons.linkPulses, (v) => $('bLink').classList.toggle('still', !v));
    const weapon = hero.weapon === null ? undefined : WEAPON_NAMES[hero.weapon];
    shown.set('attack', weapon?.attack ?? 'Punch', (v) => ($('attackName').textContent = v));
    // The swap button names the weapon it swaps to.
    shown.set('swapTo', buttons.swapTo ?? '', (v) => {
      $('bSwap').hidden = v === '';
      $('swapTo').textContent = WEAPON_NAMES[v]?.name ?? v;
    });
    const { emp } = buttons;
    shown.set('hasEmp', emp !== null, (v) => ($('bEmp').hidden = !v));
    if (emp) {
      const recharging = hero.skillCooldowns[EMP_SLOT]! / emp.cooldown;
      shown.set('empOff', recharging > 0 || hero.resource < emp.cost, (v) => $('bEmp').classList.toggle('off', v));
      // The bar along the button's foot fills back up as the EMP recharges.
      shown.set('empCharge', Math.round((1 - recharging) * 20), (v) => ($('empCd').style.transform = `scaleX(${v / 20})`));
    }
    const dash = state.rules.hero.moves?.[DASH_MOVE] as DashSettings | undefined;
    shown.set('hasDash', buttons.dash, (v) => ($('bDash').hidden = !v));
    if (dash && buttons.dash) shown.set('dashOff', hero.resource < dash.cost || hero.move !== null, (v) => $('bDash').classList.toggle('off', v));
    this.slotStrip.update(state);
    this.partCard.update(state);
    shown.set('quest', QUEST[state.quest]?.text ?? '', (v) => {
      $('quest').textContent = v;
      // A new objective lights up for a moment, so it's noticed without a banner.
      $('quest').classList.remove('new');
      void $('quest').offsetWidth;
      $('quest').classList.add('new');
    });
    const ls = currentLevel(state);
    shown.set('location', place, (v) => ($('loc').textContent = v));
    const boss = ls.enemies.find((e) => ENEMIES[e.kind]?.boss && !e.dead && e.mode === 'chase');
    // The boss bar takes the top of the screen while the fight lasts; the objective is the boss anyway.
    shown.set('bossShown', Boolean(boss), (v) => {
      $('bossbar').hidden = !v;
      ($('top').querySelector('.objective') as HTMLElement).hidden = v || !this.objectiveShown;
    });
    if (boss) {
      shown.set('bossName', ENEMIES[boss.kind]!.name, (v) => ($('bossName').textContent = v));
      shown.set('boss', Math.round((boss.hp / boss.maxHp) * 100), (v) => ($('bossFill').style.transform = `scaleX(${v / 100})`));
    }
    shown.set('fallen', hero.dead, (v) => ($('fallen').hidden = !v));
    // Counts down the rest after a wave is cleared; the next wave's own banner takes over from it.
    const rest = restLeft(state, state.levelId);
    shown.set('rest', rest === null ? 0 : Math.ceil(rest), (v) => {
      if (v <= 0) return;
      const { title, subtitle } = restBetweenWaves(v);
      this.banner(title, subtitle, Infinity);
    });
    this.feed.hold(!$('dialog').hidden || !$('log').hidden);
    this.feed.update(performance.now());
  }

  /** A title and subtitle across the screen. Shown until replaced when `seconds` is Infinity. */
  banner(title: string, subtitle = '', seconds = 2.4): void {
    this.bannerBox.show(title, subtitle, seconds);
  }

  /** A line of the story, shown in its turn: what someone says, or with no speaker, U-7's own thought. */
  say(text: string, from?: Speaker): void {
    this.feed.add(text, from);
  }

  /** Every line said has had its turn in the feed. */
  get quiet(): boolean {
    return this.feed.idle;
  }

  /** Keeps something read elsewhere, such as a page of dialogue, in the log without showing it in the feed. */
  remember(text: string, from?: Speaker): void {
    this.feed.remember(text, from);
  }

  private showLog(): void {
    const lines = this.feed.history().map(({ text, from }) => {
      const line = document.createElement('div');
      line.className = from ? `line ${from.voice}` : 'line own';
      if (from) {
        const name = document.createElement('b');
        name.textContent = from.name;
        line.append(name, ' ');
      }
      line.append(text);
      return line;
    });
    $('logLines').replaceChildren(...lines);
    $('log').hidden = false;
    $('logLines').scrollTop = $('logLines').scrollHeight;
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
