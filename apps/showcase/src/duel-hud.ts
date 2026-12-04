import type { DuelHud } from '@kiro-boss/game-engine';
import { cssHex, DUEL_RULES, SPIRIT_PALETTE, WEAPON_NAMES, type DuelResult, type WeaponFamily } from '@kiro-boss/protocol';
function div(cls: string, parent: HTMLElement, text?: string): HTMLDivElement {
  const node = document.createElement('div');
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
}
interface SideNodes {
  name: HTMLElement;
  weapon: HTMLElement;
  fill: HTMLElement;
  pips: HTMLElement[];
}
const REASONS: Record<DuelResult['reason'], string> = {
  knockout: 'Knockout',
  time: 'Time',
  forfeit: 'Forfeit',
  disconnect: 'Opponent left',
};
/** Duel overlay: two thin HP lines, the round timer, charge pips, the countdown and the result card. */
export class DuelHudView {
  private readonly root: HTMLElement;
  private readonly sides: [SideNodes, SideNodes];
  private readonly timer: HTMLElement;
  private readonly count: HTMLElement;
  private readonly card: HTMLElement;
  private readonly cardTitle: HTMLElement;
  private readonly cardSub: HTMLElement;
  constructor(parent: HTMLElement, onLeave: () => void) {
    this.root = div('duel-hud', parent);
    this.root.hidden = true;
    const bar = div('duel-bar', this.root);
    const side = (cls: string): SideNodes => {
      const box = div(`duel-side ${cls}`, bar);
      const name = div('duel-name', box);
      const weapon = div('duel-weapon', box);
      const line = div('duel-hp', box);
      const fill = div('duel-hp-fill', line);
      const pipRow = div('duel-pips', box);
      const pips = Array.from({ length: DUEL_RULES.maxCharge }, () => div('duel-pip', pipRow));
      return { name, weapon, fill, pips };
    };
    const you = side('duel-you');
    this.timer = div('duel-timer', bar);
    const them = side('duel-them');
    this.sides = [you, them];
    this.count = div('duel-count', this.root);
    const hint = div('duel-hint', this.root, 'Click to move or strike · cut pumpkins to charge · Space releases the peak attack · ');
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'duel-leave';
    leave.textContent = 'Leave';
    leave.addEventListener('click', onLeave);
    hint.appendChild(leave);
    this.card = div('duel-card', this.root);
    this.card.hidden = true;
    this.cardTitle = div('duel-card-title', this.card);
    this.cardSub = div('duel-card-sub', this.card);
    div('duel-card-note', this.card, 'Duels never add Code.');
  }
  open(hud: DuelHud, weapons: readonly [WeaponFamily, WeaponFamily]): void {
    this.root.hidden = false;
    this.card.hidden = true;
    // Left is always you, right the opponent, whichever side the server seated you on.
    const [mine, theirs] = this.sides;
    mine.name.textContent = 'You';
    theirs.name.textContent = hud.opponent.ghost ? hud.opponent.name : `@${hud.opponent.handle}`;
    mine.weapon.textContent = WEAPON_NAMES[weapons[hud.you]];
    theirs.weapon.textContent = WEAPON_NAMES[weapons[hud.you === 0 ? 1 : 0]];
    const paint = (nodes: SideNodes, color: number) => nodes.fill.style.setProperty('--side', cssHex(color));
    paint(mine, SPIRIT_PALETTE.pearl.trail);
    paint(theirs, SPIRIT_PALETTE[hud.opponent.color].rim);
  }
  close(): void {
    this.root.hidden = true;
  }
  update(hud: DuelHud): void {
    const order: Array<0 | 1> = hud.you === 0 ? [0, 1] : [1, 0];
    order.forEach((side, i) => {
      const nodes = this.sides[i]!;
      nodes.fill.style.transform = `scaleX(${Math.max(0, hud.hp[side] / DUEL_RULES.maxHp).toFixed(3)})`;
      nodes.pips.forEach((pip, k) => pip.classList.toggle('is-on', k < hud.charge[side]));
    });
    const secs = Math.ceil(hud.timeLeft);
    this.timer.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const counting = hud.countdown > 0;
    this.count.hidden = !counting;
    if (counting) this.count.textContent = String(Math.ceil(hud.countdown));
  }
  showResult(result: DuelResult, hud: DuelHud): 'win' | 'lose' | 'draw' {
    const outcome = result.winner === null ? 'draw' : result.winner === hud.you ? 'win' : 'lose';
    this.card.hidden = false;
    this.card.dataset.outcome = outcome;
    this.cardTitle.textContent = outcome === 'win' ? 'Victory' : outcome === 'lose' ? 'Defeat' : 'Draw';
    const mine = Math.round(result.hp[hud.you]);
    const theirs = Math.round(result.hp[hud.you === 0 ? 1 : 0]);
    this.cardSub.textContent = `${REASONS[result.reason]} · ${mine} to ${theirs} HP`;
    return outcome;
  }
}
