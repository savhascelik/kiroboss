import { cssHex, HANDLE_PATTERN, ONLINE_COLORS, SPIRIT_PALETTE, type BoardEntry, type OnlineColor, type RoomMember } from '@kiro-boss/protocol';
import type { OnlineState, SetupState } from '../shared/messages.js';
import { button, el, int } from './dom.js';
/**
 * Online panel: one inline Sign-In (handle, color, button; no modal), the room
 * list with Duel buttons, the leaderboard, and the hook status line.
 */
export interface OnlinePanelHandlers {
  onSignIn(handle: string, color: OnlineColor): void;
  onSignOut(): void;
  onDuel(peerId: string): void;
  onGhost(): void;
  onBoard(): void;
  onRemoveHook(): void;
  onSetupHook(): void;
}
const REASONS: Record<string, string> = {
  'handle-taken': 'That handle belongs to another key. Pick another one.',
  'auth-failed': 'Sign-in was refused. Try again.',
  'handle-rejected': 'That handle is reserved or not allowed. Pick another one.',
  'handle-cooldown': 'This key changed its handle recently. Try again tomorrow.',
  banned: 'This handle or key is banned from the arena.',
  network: 'The arena address is not valid.',
};
export class OnlinePanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  /** Holds the account and pairing section (rendered by AccountPanel). */
  readonly slot: HTMLElement;
  private readonly board: HTMLElement;
  private readonly hook: HTMLElement;
  private online: OnlineState = { status: 'off' };
  private members: readonly RoomMember[] = [];
  private selfId: string | null = null;
  private selfHandle: string | null = null;
  private color: OnlineColor = 'amber';
  private handle = '';
  private note = '';
  constructor(parent: HTMLElement, private readonly handlers: OnlinePanelHandlers) {
    this.root = el('section', 'card online-panel', parent);
    this.root.hidden = true;
    this.body = el('div', '', this.root);
    this.slot = el('div', '', this.root);
    this.board = el('div', 'board', this.root);
    this.hook = el('div', 'hook-line', this.root);
    this.render();
  }
  toggle(): boolean {
    this.root.hidden = !this.root.hidden;
    if (!this.root.hidden && this.online.status === 'online') this.handlers.onBoard();
    return !this.root.hidden;
  }
  setOnline(state: OnlineState): void {
    this.online = state;
    if (state.status !== 'online') this.members = [];
    if (state.status === 'online') {
      this.selfId = state.peerId;
      this.selfHandle = state.handle;
    }
    this.note = state.status === 'error' ? (REASONS[state.reason] ?? `Arena error: ${state.reason}.`) : '';
    this.render();
  }
  setMembers(members: readonly RoomMember[]): void {
    this.members = members;
    this.render();
  }
  setNote(note: string): void {
    this.note = note;
    this.render();
  }
  setSetup(setup: SetupState): void {
    this.hook.replaceChildren();
    if (setup.status === 'installed') {
      el('span', '', this.hook, 'Hook installed. ');
      button(this.hook, 'link', 'Remove', () => this.handlers.onRemoveHook());
    } else {
      el('span', '', this.hook, 'Hook not installed. ');
      button(this.hook, 'link', 'Set up', () => this.handlers.onSetupHook());
    }
  }
  setBoard(entries: readonly BoardEntry[], you: BoardEntry | null): void {
    this.board.replaceChildren();
    el('h3', 'card-sub', this.board, 'Code per 100 credits');
    const list = el('ol', 'board-list', this.board);
    for (const e of entries.slice(0, 10)) {
      const li = el('li', e.handle === you?.handle ? 'is-you' : '', list);
      el('span', 'board-rank', li, String(e.rank));
      el('span', 'board-handle', li, `@${e.handle}`);
      el('span', 'board-eff', li, int.format(Math.round(e.efficiency)));
    }
    if (entries.length === 0) el('p', 'card-text', this.board, 'No ranked players yet. Ranking starts at 10 credits.');
    if (you && !entries.some((e) => e.handle === you.handle)) el('p', 'card-text', this.board, `You: #${you.rank}, ${int.format(Math.round(you.efficiency))}`);
  }
  private render(): void {
    this.body.replaceChildren();
    const s = this.online;
    el('h2', 'card-title', this.body, 'Online arena');
    if (s.status === 'off' || s.status === 'error') {
      el('p', 'card-text', this.body, 'Sign in to share the field, duel and join the leaderboard. Only your handle, color, activity pulses and score totals are sent; never code, prompts or file paths.');
      this.board.replaceChildren();
      this.signInForm();
    } else if (s.status === 'connecting' || s.status === 'elsewhere') {
      const text = s.status === 'connecting' ? `Connecting as @${s.handle}…` : `Signed in as @${s.handle}. Your oldest open Kiro window holds the arena, so the field, duels and score upload run there. Code from this window still counts.`;
      el('p', 'card-text', this.body, text);
      button(el('div', 'card-actions', this.body), 'btn btn-secondary', 'Sign out', () => this.handlers.onSignOut());
    } else {
      el('p', 'card-text', this.body, `Signed in as @${s.handle}.`);
      this.memberList();
      const row = el('div', 'card-actions', this.body);
      button(row, 'btn', 'Duel the Ghost', () => this.handlers.onGhost());
      button(row, 'btn btn-secondary', 'Sign out', () => this.handlers.onSignOut());
    }
    if (this.note) el('p', 'card-note', this.body, this.note);
  }
  private signInForm(): void {
    const form = el('form', 'signin', this.body);
    const input = el('input', 'input', form);
    input.placeholder = 'handle';
    input.maxLength = 20;
    input.value = this.handle;
    input.setAttribute('aria-label', 'Handle');
    input.addEventListener('input', () => (this.handle = input.value.trim().toLowerCase()));
    const swatches = el('div', 'swatches', form);
    for (const color of ONLINE_COLORS) {
      const b = button(swatches, `swatch${color === this.color ? ' is-on' : ''}`, '', () => {
        this.color = color;
        for (const node of swatches.children) node.classList.toggle('is-on', node === b);
      });
      b.title = SPIRIT_PALETTE[color].name;
      b.setAttribute('aria-label', SPIRIT_PALETTE[color].name);
      b.style.setProperty('--swatch', cssHex(SPIRIT_PALETTE[color].rim));
    }
    const submit = el('button', 'btn', form, 'Sign in');
    submit.type = 'submit';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!HANDLE_PATTERN.test(this.handle)) {
        this.setNote('Handles are 3 to 20 characters: a-z, 0-9, _ and -.');
        return;
      }
      this.handlers.onSignIn(this.handle, this.color);
    });
  }
  private memberList(): void {
    // A paired browser shares this handle: it is the same player, not an opponent.
    const others = this.members.filter((m) => m.peerId !== this.selfId && m.handle !== this.selfHandle);
    if (others.length === 0) {
      el('p', 'card-text', this.body, 'Nobody else is on this field right now.');
      return;
    }
    const list = el('ul', 'members', this.body);
    for (const m of others) {
      const li = el('li', '', list);
      const dot = el('span', 'dot', li);
      dot.style.setProperty('--swatch', cssHex(SPIRIT_PALETTE[m.color].rim));
      el('span', 'member-handle', li, `@${m.handle}`);
      const duel = button(li, 'btn btn-small', m.inDuel ? 'In a duel' : 'Duel', () => this.handlers.onDuel(m.peerId));
      duel.disabled = m.inDuel;
    }
  }
}
