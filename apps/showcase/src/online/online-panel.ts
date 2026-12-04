import {
  cssHex,
  GHOST_NAME,
  HANDLE_PATTERN,
  ONLINE_COLORS,
  ROOM_CAPACITY,
  SPIRIT_PALETTE,
  type AccountRole,
  type OnlineColor,
  type RoomMember,
  type Visibility,
} from '@kiro-boss/protocol';
import { AccountBox } from './account-box.js';
import type { LinkStatus } from './arena-link.js';
import { BoardView } from './board-view.js';
export interface PanelHandlers {
  signIn(handle: string, color: OnlineColor): void;
  signOut(): void;
  requestDuel(peerId: string): void;
  ghostDuel(): void;
  answer(duelId: string, accept: boolean): void;
  loadBoard(): void;
  pair(pairCode: string, color: OnlineColor): void;
  setVisibility(visibility: Visibility): void;
}
function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}
function dot(parent: HTMLElement, color: OnlineColor | 'pearl'): void {
  node('span', 'spirit-dot', parent).style.background = cssHex(SPIRIT_PALETTE[color].rim);
}
const STATUS_TEXT: Record<string, string> = {
  'auth-failed': 'Sign-in failed.',
  'handle-taken': 'That handle belongs to another key. Pick another.',
  network: 'The arena is not reachable right now.',
  'no-ed25519': 'This browser cannot create an Ed25519 key.',
  'handle-rejected': 'That handle is reserved or not allowed. Pick another.',
  'handle-cooldown': 'This key changed its handle recently. Try again tomorrow.',
  banned: 'This handle or key is banned from the arena.',
  revoked: 'The extension revoked this browser. Pair again with a new code.',
  'pair-invalid': 'That code is wrong, used or expired. Ask the extension for a new one.',
  stale: 'Your clock is far off. Check the time and try again.',
};
/** Online panel: one-step sign-in, the field's members with Duel buttons, the ghost, and the leaderboard. */
export class OnlinePanel {
  readonly panel: HTMLElement;
  private readonly form: HTMLElement;
  private readonly handle: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly members: HTMLElement;
  private readonly signOutBtn: HTMLButtonElement;
  private readonly board: BoardView;
  private readonly invite: HTMLElement;
  private readonly account: AccountBox;
  private readonly tabs = new Map<'field' | 'board', [HTMLButtonElement, HTMLElement]>();
  private color: OnlineColor = 'amber';
  private online = false;
  constructor(parent: HTMLElement, cardParent: HTMLElement, private readonly handlers: PanelHandlers) {
    this.panel = node('div', 'pop-panel online-panel', parent);
    this.panel.hidden = true;
    const head = node('div', 'pop-tabs', this.panel);
    const field = node('div', 'pop-page', this.panel);
    const boardPage = node('div', 'pop-page', this.panel);
    for (const [key, label, page] of [['field', 'Field', field], ['board', 'Leaderboard', boardPage]] as const) {
      const tab = node('button', 'pop-tab', head, label);
      tab.type = 'button';
      tab.addEventListener('click', () => this.show(key));
      this.tabs.set(key, [tab, page]);
    }
    this.form = node('form', 'signin', field);
    this.handle = node('input', 'signin-handle', this.form);
    Object.assign(this.handle, { placeholder: 'handle', maxLength: 20, autocomplete: 'off', spellcheck: false });
    this.handle.value = localStorage.getItem('kiro-boss.handle') ?? '';
    const swatches = node('div', 'swatches', this.form);
    const stored = localStorage.getItem('kiro-boss.color');
    if (stored && (ONLINE_COLORS as readonly string[]).includes(stored)) this.color = stored as OnlineColor;
    for (const color of ONLINE_COLORS) {
      const sw = node('button', 'swatch', swatches);
      sw.type = 'button';
      sw.title = SPIRIT_PALETTE[color].name;
      sw.style.setProperty('--sw', cssHex(SPIRIT_PALETTE[color].rim));
      sw.classList.toggle('is-on', color === this.color);
      sw.addEventListener('click', () => {
        this.color = color;
        for (const other of swatches.children) other.classList.toggle('is-on', other === sw);
      });
    }
    const go = node('button', 'pop-btn', this.form, 'Sign in');
    go.type = 'submit';
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const handle = this.handle.value.trim().toLowerCase();
      if (!HANDLE_PATTERN.test(handle)) return this.say('3 to 20 characters: a-z, 0-9, - and _.');
      localStorage.setItem('kiro-boss.handle', handle);
      localStorage.setItem('kiro-boss.color', this.color);
      handlers.signIn(handle, this.color);
    });
    this.status = node('p', 'pop-note', field, 'Network stays off until you sign in or pair. Others see you in your color; you see yourself in pearl.');
    this.account = new AccountBox(field, { pair: (code) => handlers.pair(code, this.color), setVisibility: handlers.setVisibility }, (text) => this.say(text));
    this.members = node('ul', 'member-list', field);
    this.signOutBtn = node('button', 'pop-link', field, 'Sign out');
    this.signOutBtn.type = 'button';
    this.signOutBtn.hidden = true;
    this.signOutBtn.addEventListener('click', () => handlers.signOut());
    this.board = new BoardView(boardPage);
    this.invite = node('div', 'invite-card', cardParent);
    this.invite.hidden = true;
    this.setMembers([], null);
    this.show('field');
  }
  toggle(open = this.panel.hidden): boolean {
    this.panel.hidden = !open;
    return open;
  }
  private show(key: 'field' | 'board'): void {
    for (const [k, [tab, page]] of this.tabs) {
      tab.classList.toggle('is-on', k === key);
      page.hidden = k !== key;
    }
    if (key === 'board' && this.online) {
      this.board.loading();
      this.handlers.loadBoard();
    }
  }
  say(text: string): void {
    this.status.textContent = text;
  }
  setStatus(link: LinkStatus): void {
    this.online = link.status === 'online';
    this.form.hidden = link.status === 'online' || link.status === 'connecting' || link.status === 'pairing';
    this.account.setSignedIn(link.status === 'online');
    this.signOutBtn.hidden = link.status === 'off' || link.status === 'error';
    if (link.status === 'online') this.say(`Signed in as @${link.handle}.`);
    else if (link.status === 'connecting') this.say(`Connecting as @${link.handle}…`);
    else if (link.status === 'pairing') this.say('Pairing this browser…');
    else if (link.status === 'error') this.say(STATUS_TEXT[link.reason] ?? `Arena error: ${link.reason}.`);
    else this.say('Network is off.');
    if (!this.online) this.board.offline();
  }
  setAccount(role: AccountRole, visibility: Visibility): void {
    this.account.setAccount(role, visibility);
  }
  setMembers(members: readonly RoomMember[], selfId: string | null, selfHandle: string | null = null): void {
    const rows: HTMLElement[] = [];
    const ghost = document.createElement('li');
    ghost.className = 'member';
    dot(ghost, 'violet');
    node('span', 'member-name', ghost, GHOST_NAME);
    node('span', 'member-state', ghost, 'ready');
    this.duelButton(ghost, () => this.handlers.ghostDuel(), false);
    rows.push(ghost);
    if (members.length > 0) {
      const count = document.createElement('li');
      count.className = 'member-count';
      count.textContent = `${members.length} of ${ROOM_CAPACITY} on this field`;
      rows.push(count);
    }
    for (const m of members) {
      const li = document.createElement('li');
      li.className = 'member';
      const self = m.peerId === selfId;
      const mine = self || (selfHandle !== null && m.handle === selfHandle);
      dot(li, self ? 'pearl' : m.color);
      node('span', 'member-name', li, `@${m.handle}${self ? ' (you)' : mine ? ' (you, in Kiro)' : ''}`);
      node('span', 'member-state', li, m.inDuel ? 'in a duel' : m.working ? 'working' : 'resting');
      if (!mine) this.duelButton(li, () => this.handlers.requestDuel(m.peerId), m.inDuel);
      rows.push(li);
    }
    this.members.replaceChildren(...rows);
  }
  private duelButton(parent: HTMLElement, onClick: () => void, disabled: boolean): void {
    const b = node('button', 'pop-btn member-duel', parent, 'Duel');
    b.type = 'button';
    b.disabled = disabled;
    b.addEventListener('click', onClick);
  }
  setBoard(entries: Parameters<BoardView['show']>[0], you: Parameters<BoardView['show']>[1]): void {
    this.board.show(entries, you);
  }
  showInvite(duelId: string, from: RoomMember): void {
    this.invite.replaceChildren();
    dot(this.invite, from.color);
    node('span', 'invite-text', this.invite, `@${from.handle} asks for a duel`);
    for (const [label, accept] of [['Accept', true], ['Decline', false]] as const) {
      const b = node('button', accept ? 'pop-btn' : 'pop-link', this.invite, label);
      b.type = 'button';
      b.addEventListener('click', () => {
        this.hideInvite();
        this.handlers.answer(duelId, accept);
      });
    }
    this.invite.hidden = false;
  }
  hideInvite(): void {
    this.invite.hidden = true;
  }
}
