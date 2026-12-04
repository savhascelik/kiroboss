import { REPORT_REASONS, type PublicProfile, type ReportReason } from '@kiro-boss/protocol';
import { button, int, node, rankText, spiritDot, STATE_TEXT } from './dom.js';

export interface ProfileHandlers {
  watch(handle: string): void;
  board(): void;
  close(): void;
  report(handle: string, reason: ReportReason): Promise<boolean>;
}
const REASON_TEXT: Record<ReportReason, string> = {
  impersonation: 'Impersonation',
  'offensive-handle': 'Offensive handle',
  cheating: 'Cheating',
  harassment: 'Harassment',
  other: 'Something else',
};

/** A public profile: efficiency and rank (all-time, season), bosses cut, duel record, and a report action. */
export class ProfileView {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  constructor(parent: HTMLElement, private readonly handlers: ProfileHandlers) {
    this.root = node('section', 'sheet profile-sheet', parent);
    this.root.setAttribute('aria-label', 'Profile');
    this.root.hidden = true;
    this.body = node('div', '', this.root);
  }
  close(): void {
    this.root.hidden = true;
  }
  loading(handle: string): void {
    this.root.hidden = false;
    this.frame(`@${handle}`);
    node('p', 'pop-empty', this.body, 'Loading…');
  }
  /** Unknown, hidden and banned handles all read the same. */
  missing(handle: string): void {
    this.root.hidden = false;
    this.frame(`@${handle}`);
    node('p', 'pop-empty', this.body, 'No public profile under this handle.');
  }
  show(p: PublicProfile): void {
    this.root.hidden = false;
    const title = this.frame('');
    spiritDot(title, p.color);
    node('span', '', title, `@${p.handle}`);
    node('p', 'pop-note', this.body, `${STATE_TEXT[p.state]} · playing since ${new Date(p.since).toISOString().slice(0, 10)}`);
    const grid = node('dl', 'profile-grid', this.body);
    const stat = (label: string, value: string) => {
      node('dt', '', grid, label);
      node('dd', '', grid, value);
    };
    stat('This season', `${int.format(Math.round(p.season.efficiency))} per 100 credits · ${rankText(p.season.rank)}`);
    stat('All-time', `${int.format(Math.round(p.all.efficiency))} per 100 credits · ${rankText(p.all.rank)}`);
    stat('Code', int.format(Math.round(p.all.points)));
    stat('Bosses cut', int.format(p.bosses));
    stat('Duels', `${p.duels.won} won · ${p.duels.lost} lost · ${p.duels.drawn} drawn`);
    const row = node('div', 'sheet-actions', this.body);
    if (p.state !== 'offline') button(row, 'pop-btn', p.state === 'duel' ? 'Watch the duel' : 'Watch', () => this.handlers.watch(p.handle));
    button(row, 'pop-link', 'Leaderboard', () => this.handlers.board());
    this.reportForm(p.handle);
  }
  private frame(text: string): HTMLElement {
    this.body.replaceChildren();
    const head = node('div', 'sheet-head', this.body);
    const title = node('h2', 'sheet-title', head, text);
    button(head, 'pop-link', 'Close', () => this.handlers.close());
    return title;
  }
  private reportForm(handle: string): void {
    const details = node('details', 'report', this.body);
    node('summary', '', details, 'Report this handle');
    const form = node('form', 'report-form', details);
    const select = node('select', 'signin-handle', form);
    select.setAttribute('aria-label', 'Reason');
    for (const reason of REPORT_REASONS) {
      const opt = node('option', '', select, REASON_TEXT[reason]);
      opt.value = reason;
    }
    const send = node('button', 'pop-btn', form, 'Send report');
    send.type = 'submit';
    const note = node('p', 'pop-note', details);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      send.disabled = true;
      void this.handlers.report(handle, select.value as ReportReason).then((ok) => {
        note.textContent = ok ? 'Thanks. The report was sent.' : 'The report could not be sent. Try again later.';
        send.disabled = ok;
      });
    });
  }
}
