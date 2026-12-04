import type { OnlinePlayer } from '@kiro-boss/protocol';
import { button, node, rankText, spiritDot, STATE_TEXT } from './dom.js';

export interface LobbyHandlers {
  watch(player: OnlinePlayer): void;
  board(): void;
}
/** Rows shown before the list folds into "and N more". */
const SHOWN = 8;

/**
 * "Online now": a quiet list of public players (@handle, spirit color, state,
 * season rank). Hidden players never reach it: the server leaves them out.
 * Clicking a row opens their field, or their duel when it can be watched.
 */
export class LobbyView {
  readonly root: HTMLElement;
  private readonly count: HTMLElement;
  private readonly list: HTMLElement;
  private readonly more: HTMLElement;
  private open = true;
  constructor(parent: HTMLElement, private readonly handlers: LobbyHandlers) {
    this.root = node('section', 'lobby', parent);
    this.root.setAttribute('aria-label', 'Online now');
    this.root.hidden = true;
    const head = node('div', 'lobby-head', this.root);
    const toggle = button(head, 'lobby-title', 'Online now', () => this.setOpen(!this.open));
    toggle.setAttribute('aria-expanded', 'true');
    this.count = node('span', 'lobby-count', head);
    this.list = node('ul', 'lobby-list', this.root);
    this.more = node('p', 'lobby-more', this.root);
    button(this.root, 'pop-link lobby-board', 'Leaderboard', () => handlers.board());
  }
  private setOpen(open: boolean): void {
    this.open = open;
    this.list.hidden = !open;
    this.more.hidden = !open || this.more.textContent === '';
    this.root.querySelector('.lobby-title')?.setAttribute('aria-expanded', String(open));
  }
  /** Shown once the spectator channel answers; hidden again when it is not reachable. */
  setAvailable(on: boolean): void {
    this.root.hidden = !on;
  }
  show(players: readonly OnlinePlayer[], total: number): void {
    this.count.textContent = String(total);
    const rows = players.slice(0, SHOWN).map((p) => this.row(p));
    if (rows.length === 0) {
      const li = document.createElement('li');
      li.className = 'lobby-empty';
      li.textContent = 'Nobody is online right now.';
      rows.push(li);
    }
    this.list.replaceChildren(...rows);
    const rest = total - Math.min(players.length, SHOWN);
    this.more.textContent = rest > 0 ? `and ${rest} more` : '';
    this.setOpen(this.open);
  }
  private row(p: OnlinePlayer): HTMLElement {
    const li = document.createElement('li');
    const b = button(li, 'lobby-row', '', () => this.handlers.watch(p));
    const watchable = p.state !== 'duel' || p.duelId !== null;
    b.disabled = !watchable;
    b.title = p.state === 'duel' ? (p.duelId ? `Watch @${p.handle}'s duel` : 'This duel is private') : `Watch @${p.handle}`;
    spiritDot(b, p.color);
    node('span', 'lobby-handle', b, `@${p.handle}`);
    node('span', 'lobby-state', b, STATE_TEXT[p.state]);
    node('span', 'lobby-rank', b, rankText(p.rank));
    return li;
  }
}
