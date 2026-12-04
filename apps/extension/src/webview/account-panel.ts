import type { ClientMessage, DelegateInfo, ServerMessage, Visibility } from '@kiro-boss/protocol';
import type { OnlineState } from '../shared/messages.js';
import { button, el } from './dom.js';

/**
 * Visibility and browser pairing, inside the online panel. The host signs the
 * delegation with this window's key; this view only asks for a code, shows the
 * one the arena granted, and lists or revokes paired browsers.
 */
export class AccountPanel {
  readonly root: HTMLElement;
  private online = false;
  private visibility: Visibility = 'public';
  private code: { pairCode: string; expiresAt: number } | null = null;
  private delegates: DelegateInfo[] = [];
  private note = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(parent: HTMLElement, private readonly send: (message: ClientMessage) => void) {
    this.root = el('div', 'account', parent);
    this.render();
  }
  setOnline(state: OnlineState): void {
    const online = state.status === 'online';
    if (online && !this.online) this.send({ t: 'pair.list' });
    if (!online) {
      this.code = null;
      this.delegates = [];
      this.note = '';
    }
    this.online = online;
    this.render();
  }
  /** Account and pairing answers from the arena; everything else is ignored. */
  receive(message: ServerMessage): void {
    switch (message.t) {
      case 'account':
        this.visibility = message.visibility;
        break;
      case 'pair.granted':
        this.code = { pairCode: message.pairCode, expiresAt: message.expiresAt };
        this.note = '';
        break;
      case 'pair.linked':
        this.code = null;
        this.note = 'A browser was paired. It can play and duel as you for 7 days; scores still come only from here.';
        this.send({ t: 'pair.list' });
        break;
      case 'pair.delegates':
        this.delegates = message.delegates;
        break;
      default:
        return;
    }
    this.render();
  }
  private render(): void {
    this.root.replaceChildren();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (!this.online) return;
    const label = el('label', 'toggle', this.root);
    const box = el('input', '', label);
    box.type = 'checkbox';
    box.checked = this.visibility === 'hidden';
    el('span', '', label, 'Appear offline');
    box.addEventListener('change', () => this.send({ t: 'visibility.set', visibility: box.checked ? 'hidden' : 'public' }));
    el('p', 'card-text', this.root, this.visibility === 'hidden' ? 'Hidden: no online list, spectating or public profile.' : 'Public: visitors on the site can see you online and watch your field (activity kinds only).');
    el('h3', 'card-sub', this.root, 'Paired browsers');
    if (this.code) this.codeBox(this.code);
    else button(el('div', 'card-actions', this.root), 'btn btn-secondary', 'Pair a browser', () => this.send({ t: 'pair.begin' }));
    if (this.note) el('p', 'card-note', this.root, this.note);
    if (this.delegates.length === 0) el('p', 'card-text', this.root, 'None yet. Pair one to use the same handle on the site.');
    const list = el('ul', 'delegates', this.root);
    for (const d of this.delegates) {
      const li = el('li', '', list);
      el('span', '', li, `Paired ${day(d.createdAt)}, until ${day(d.expiresAt)}`);
      button(li, 'btn btn-small btn-secondary', 'Revoke', () => this.send({ t: 'pair.revoke', id: d.id }));
    }
    if (this.delegates.length > 1) button(el('div', 'card-actions', this.root), 'link', 'Revoke all', () => this.send({ t: 'pair.revoke', id: 'all' }));
  }
  private codeBox(code: { pairCode: string; expiresAt: number }): void {
    const box = el('div', 'pair-box', this.root);
    el('div', 'pair-code', box, code.pairCode);
    const left = el('p', 'card-text', box);
    const tick = () => {
      const s = Math.max(0, Math.round((code.expiresAt - Date.now()) / 1000));
      left.textContent = s > 0 ? `Type it on boss.flownie.com within ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. It works once.` : 'This code expired.';
      if (s === 0 && this.code === code) {
        this.code = null;
        this.render();
      }
    };
    tick();
    this.timer = setInterval(tick, 1000);
  }
}
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
