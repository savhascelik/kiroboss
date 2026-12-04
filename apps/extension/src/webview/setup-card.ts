import type { SetupState } from '../shared/messages.js';
import { button, el } from './dom.js';
/**
 * The one setup card. It lists every path the install writes; pressing Install is
 * the consent. "Not now" only hides the card in this view.
 */
export interface SetupCardHandlers {
  onInstall(): void;
  onUpdate(): void;
}
export class SetupCard {
  private readonly root: HTMLElement;
  private dismissed = false;
  private state: SetupState = { status: 'untrusted' };
  constructor(parent: HTMLElement, private readonly handlers: SetupCardHandlers) {
    this.root = el('section', 'card setup-card', parent);
    this.root.hidden = true;
  }
  /** Shows the card again (dock or panel asked for it). */
  open(): void {
    this.dismissed = false;
    this.render();
  }
  set(state: SetupState): void {
    this.state = state;
    if (state.status === 'installed') this.dismissed = false;
    this.render();
  }
  private render(): void {
    const s = this.state;
    this.root.replaceChildren();
    this.root.hidden = this.dismissed || s.status === 'installed';
    if (this.root.hidden) return;
    const title = (text: string) => el('h2', 'card-title', this.root, text);
    const text = (t: string) => el('p', 'card-text', this.root, t);
    const actions = () => el('div', 'card-actions', this.root);
    const notNow = (row: HTMLElement) =>
      button(row, 'btn btn-secondary', 'Not now', () => {
        this.dismissed = true;
        this.render();
      });
    switch (s.status) {
      case 'untrusted':
        title('Restricted Mode');
        text('Kiro runs no hooks in an untrusted workspace, so nothing is installed here. Trust the workspace to connect Kiro Boss.');
        notNow(actions());
        return;
      case 'node-missing':
        title('Node.js 20 or newer is needed');
        text(`The hook runs with Node.js. ${s.detail} Nothing was installed.`);
        notNow(actions());
        return;
      case 'error':
        title('Setup failed');
        text(s.detail);
        notNow(actions());
        return;
      case 'needs-consent':
      case 'outdated': {
        const outdated = s.status === 'outdated';
        title(outdated ? 'Update the Kiro Boss hook' : 'Connect Kiro Boss to Kiro');
        text(
          outdated
            ? 'The installed recorder is older than this version. Update rewrites exactly these files:'
            : 'A global Kiro hook records prompt, tool and stop events for the field. Install writes exactly these files:',
        );
        const list = el('ul', 'card-paths', this.root);
        for (const path of s.paths) el('li', '', list, path);
        text('The recorder prints nothing, always exits 0 and never stores code or tool output. Remove deletes these files again.');
        const row = actions();
        button(row, 'btn', outdated ? 'Update' : 'Install', () => (outdated ? this.handlers.onUpdate() : this.handlers.onInstall()));
        notNow(row);
        return;
      }
    }
  }
}
