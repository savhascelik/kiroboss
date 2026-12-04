import type { DuelHud } from '@kiro-boss/game-engine';
import { cssHex, DUEL_RULES, SPIRIT_PALETTE, WEAPON_NAMES, type DuelResult, type RoomMember, type WeaponFamily } from '@kiro-boss/protocol';
import { button, el } from './dom.js';
/** Duel overlay: two thin HP lines, the timer, charge pips, a result card and the invite card. */
interface Side {
  name: HTMLElement;
  weapon: HTMLElement;
  hp: HTMLElement;
  pips: HTMLElement[];
}
export class DuelHudView {
  private readonly root: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly sides: [Side, Side];
  private readonly result: HTMLElement;
  private readonly invite: HTMLElement;
  constructor(parent: HTMLElement, overlay: HTMLElement, onLeave: () => void) {
    this.root = el('div', 'duel-hud', parent);
    this.root.hidden = true;
    const side = (cls: string): Side => {
      const box = el('div', `duel-side ${cls}`, this.root);
      const name = el('div', 'duel-name', box);
      const weapon = el('div', 'duel-weapon', box);
      const hp = el('div', 'duel-hp-fill', el('div', 'duel-hp', box));
      const pipRow = el('div', 'duel-pips', box);
      const pips = Array.from({ length: DUEL_RULES.maxCharge }, () => el('span', 'pip', pipRow));
      return { name, weapon, hp, pips };
    };
    this.sides = [side('duel-you'), side('duel-them')];
    this.timer = el('div', 'duel-timer', this.root);
    button(this.root, 'btn btn-secondary duel-leave', 'Leave', onLeave);
    this.result = el('div', 'card duel-result', overlay);
    this.result.hidden = true;
    this.invite = el('div', 'card invite', overlay);
    this.invite.hidden = true;
  }
  show(on: boolean): void {
    this.root.hidden = !on;
    if (!on) this.result.hidden = true;
  }
  update(hud: DuelHud, weapons: readonly [WeaponFamily, WeaponFamily]): void {
    const me = hud.you;
    const them = me === 0 ? 1 : 0;
    const rows: Array<[Side, number, string, string]> = [
      [this.sides[0], me, 'You', cssHex(SPIRIT_PALETTE.pearl.rim)],
      [this.sides[1], them, hud.opponent.ghost ? hud.opponent.name : `@${hud.opponent.handle}`, cssHex(SPIRIT_PALETTE[hud.opponent.color].rim)],
    ];
    for (const [side, index, name, color] of rows) {
      side.name.textContent = name;
      side.weapon.textContent = WEAPON_NAMES[weapons[index]!];
      side.hp.style.transform = `scaleX(${Math.max(0, hud.hp[index]! / DUEL_RULES.maxHp).toFixed(3)})`;
      side.hp.style.setProperty('--swatch', color);
      side.pips.forEach((pip, i) => pip.classList.toggle('is-on', i < hud.charge[index]!));
    }
    this.timer.textContent = hud.countdown > 0 ? String(Math.ceil(hud.countdown)) : `${Math.ceil(Math.max(0, hud.timeLeft))}s`;
  }
  showResult(result: DuelResult, you: 0 | 1): void {
    this.result.replaceChildren();
    const won = result.winner === you;
    const title = result.winner === null ? 'Draw' : won ? 'Victory' : 'Defeat';
    el('h2', 'card-title', this.result, title);
    const why = { knockout: 'Knockout', time: 'Time', forfeit: 'Forfeit', disconnect: 'Opponent left' }[result.reason];
    const other = you === 0 ? 1 : 0;
    el('p', 'card-text', this.result, `${why} · HP ${Math.round(result.hp[you])} vs ${Math.round(result.hp[other])} · harvests ${result.harvests[you]} vs ${result.harvests[other]}`);
    el('p', 'card-note', this.result, 'Duels never add Code.');
    this.result.hidden = false;
  }
  showInvite(from: RoomMember, onAnswer: (accept: boolean) => void): void {
    this.invite.replaceChildren();
    el('h2', 'card-title', this.invite, `@${from.handle} wants to duel`);
    el('p', 'card-text', this.invite, 'One 60 s round on the field. Pick your weapon, then harvest pumpkins to charge its peak attack.');
    const row = el('div', 'card-actions', this.invite);
    const answer = (accept: boolean) => {
      this.invite.hidden = true;
      onAnswer(accept);
    };
    button(row, 'btn', 'Accept', () => answer(true));
    button(row, 'btn btn-secondary', 'Decline', () => answer(false));
    this.invite.hidden = false;
  }
  hideInvite(): void {
    this.invite.hidden = true;
  }
}
