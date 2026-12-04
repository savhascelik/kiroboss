import { cssHex, DUEL_RULES, SPIRIT_PALETTE, WEAPON_NAMES, type DuelResult } from '@kiro-boss/protocol';
import type { DuelWatch } from './duel-watch.js';
import { button, node, rankText, spiritDot, STATE_TEXT } from './dom.js';
import type { SpectatorField } from './spectate-field.js';

export interface WatchBarHandlers {
  back(): void;
  profile(handle: string): void;
}
const REASONS: Record<DuelResult['reason'], string> = { knockout: 'Knockout', time: 'Time', forfeit: 'Forfeit', disconnect: 'A player left' };

/**
 * The spectator caption. Watching a player: their spirit, state, rank and what
 * their activity looks like (pulse count, last test). Watching a duel: both
 * names, two HP lines, the timer and the result. Always with a way back.
 */
export class WatchBar {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly duel: HTMLElement;
  private readonly fills: [HTMLElement, HTMLElement];
  private readonly names: [HTMLElement, HTMLElement];
  private readonly timer: HTMLElement;
  private readonly result: HTMLElement;
  private readonly profileBtn: HTMLButtonElement;
  private handle: string | null = null;
  constructor(parent: HTMLElement, handlers: WatchBarHandlers) {
    this.root = node('div', 'watch-bar', parent);
    this.root.hidden = true;
    const line = node('div', 'watch-line', this.root);
    this.title = node('span', 'watch-title', line);
    this.detail = node('span', 'watch-detail', line);
    this.profileBtn = button(line, 'pop-link', 'Profile', () => this.handle && handlers.profile(this.handle));
    button(line, 'pop-link', 'Back to the demo', () => handlers.back());
    this.duel = node('div', 'watch-duel', this.root);
    const side = (cls: string) => {
      const box = node('div', `duel-side ${cls}`, this.duel);
      const name = node('div', 'duel-name', box);
      const fill = node('div', 'duel-hp-fill', node('div', 'duel-hp', box));
      return [name, fill] as const;
    };
    const [n0, f0] = side('duel-you');
    this.timer = node('div', 'duel-timer', this.duel);
    const [n1, f1] = side('duel-them');
    this.names = [n0, n1];
    this.fills = [f0, f1];
    this.result = node('div', 'watch-result', this.root);
  }
  hide(): void {
    this.root.hidden = true;
    this.handle = null;
  }
  /** "Waiting" and "ended" captions while no stream is shown. */
  note(text: string): void {
    this.root.hidden = false;
    this.duel.hidden = true;
    this.result.hidden = true;
    this.profileBtn.hidden = true;
    this.title.replaceChildren();
    this.title.textContent = text;
    this.detail.textContent = '';
  }
  player(field: SpectatorField): void {
    this.root.hidden = false;
    this.duel.hidden = true;
    this.result.hidden = true;
    this.profileBtn.hidden = false;
    this.handle = field.handle;
    this.title.replaceChildren();
    spiritDot(this.title, field.color);
    node('span', '', this.title, `Watching @${field.handle}`);
    const test = field.lastTest ? ` · last test ${field.lastTest}` : '';
    this.detail.textContent = `${STATE_TEXT[field.state]} · ${rankText(field.rank)} · ${field.pulses} actions seen${test}`;
  }
  duelView(watch: DuelWatch): void {
    this.root.hidden = false;
    this.duel.hidden = false;
    this.profileBtn.hidden = true;
    this.handle = null;
    this.title.textContent = 'Live duel';
    this.detail.textContent = 'read-only, the same frames the players see';
    const hud = watch.hud;
    watch.sides.forEach((s, i) => {
      this.names[i]!.textContent = `@${s.handle} · ${WEAPON_NAMES[watch.weapons[i]!]}`;
      this.fills[i]!.style.setProperty('--side', cssHex(SPIRIT_PALETTE[s.color].rim));
      this.fills[i]!.style.transform = `scaleX(${Math.max(0, hud.hp[i]! / DUEL_RULES.maxHp).toFixed(3)})`;
    });
    const secs = Math.max(0, Math.ceil(hud.timeLeft));
    this.timer.textContent = hud.countdown > 0 ? String(Math.ceil(hud.countdown)) : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const r = watch.result;
    this.result.hidden = r === null;
    if (r) {
      const winner = r.winner === null ? 'Draw' : `@${watch.sides[r.winner].handle} wins`;
      this.result.textContent = `${winner} · ${REASONS[r.reason]}`;
    }
  }
}
